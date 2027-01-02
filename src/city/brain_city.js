/* ============================================================
   city/brain_city.js — the city street as a CONFIGURATION of CBZ.brain.

   The street used to decide everything in private: peds.js rolled its own
   witness table (snitchPropensity + a 30 m disc that tagged everyone, eyes
   or no eyes), its own flee/film/cower dice off an aggression band, and a
   crowd panic that bolted every body in range ON THE SAME FRAME; gangs.js ran
   its own "lost as many as are standing" rout rule and its own -100..100
   standing counter; aigoals.js kept a private expiring grudge slot. CBZ.brain
   is the one decision layer every game shares; this file is the city's seam
   onto it and the ONLY place the street speaks brain:

     • adopt(ped)      registers a street body — pedestrian, ganger, crew (the
                       player's people) or soldier — with a personality read off
                       castTraits, a faction (civilians / gang:<id> / org:<id> /
                       player) and a clique that is also its morale group; a
                       set's boss is its clique leader. Idempotent and
                       allocation-free when nothing changed; a recycled crowd
                       rig (new name) or a recruited civilian re-registers.
     • executor        act.use("city", …): the brain moves a city body through
                       peds.js's EXISTING fields (finalGoal/path/target/state)
                       and its existing melee (rage → the combat_iq beat in
                       move()). Movement internals are the MOVES lead's; the
                       melee animation is the VERBS lead's.
     • crime(...)      a crime on the street → social.crime: witnesses are the
                       bodies that could SEE it (cone, range, walls) or HEAR it,
                       each picks flee/film/report/intervene/cower by
                       personality, and the city's omerta (gang turf, a set
                       never ratting its own block) thins the callers.
     • think(ped, …)   the per-ped consumer: a heard bang or a witness record
                       becomes a flee / film / cower / report / intervene after
                       a REACTION DELAY (distance + personality + a stable per-
                       body offset: nobody reacts on the same frame), and a
                       chosen reaction DWELLS — only a more urgent one may cut
                       it short (a gawker the gun walks towards runs; a runner
                       never turns back into a gawker).
     • threat(ped, …)  fight/flee/freeze/cover/surrender through threat.respond,
                       with the street's panic field fed in as morale rattle:
                       ONE RUNNER SETS OTHERS RUNNING, a ripple, not a flip.
     • retaliate(...)  a hit on a ganger/soldier → social.retaliate; the answer
                       is PROPORTIONAL (glare / shove / fists / the gun) and the
                       man told "fists" draws only if it stops being a fist fight.
     • memberDown / broken   morale.death on the set; morale.broken is the rout.
     • standing        brain.rep per gang faction IS the player's standing with
                       that set; gang.standing is only its persisted mirror.
     • grudge          aigoals' NPC-vs-NPC feud slot → memory.grudge.

   Degrade-safe: with CBZ.brain absent every entry point returns false/-1 and
   the caller's thin remainder runs. Loads under plain node
   (tools/brain-sim-city.mjs builds fake peds against the real brain).
============================================================ */
(function () {
  "use strict";
  /* What he has seen and how he takes it stands on a record of its own, one thing on him instead of 25: Safari gives up on a
     record of more than 512 fields (city/peds.js Ped), and people had come to that. */
  function Nerve() {
    this._cbBang = this._cbShoveT = this._cbNear = this._cbSig = this._cbThreatT = this._cbThreatAt = this._cbHeardT = this._cbBangAt =
    this._cbAfterX = this._cbAfterZ = this._cbConfrontT = this._leavePath = this._leaveRouted = this._cbW = this._cbWT = this._cbWDone =
    this._cbWAt = this._cbRing = this._cbGo = this._cbStill = this._cbRad = this._cbFilm = this._cbStay = this._cbLook = this._cbGoT =
    this._cbDuck = this._cbFroze = this._cbHelp = this._cbKnee =
    this._cbWary = this._cbShun = this._cbShunT = this._cbSaw = this._cbMine = this._cbTurn = this._cbNews = undefined;
  }
  const nerveOf = function (p) { return p._cbRec || (p._cbRec = new Nerve()); };
  const W = typeof window !== "undefined" ? window : globalThis.window;
  const CBZ = W && W.CBZ;
  if (!CBZ) { if (typeof module !== "undefined") module.exports = null; return; }
  const GAME = "city";
  function econ() { return !!(CBZ.economyMode && CBZ.economyMode()); }
  const g = CBZ.game || (CBZ.game = {});

  function BR() { return CBZ.brain || null; }
  function PA() { return CBZ.city && CBZ.city.playerActor; }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function now() { const b = BR(); return b ? b.now() : (CBZ.now || 0) / 1000; }
  function posOf(a) { return a && (a.pos || (a.group && a.group.position)) || null; }
  function isPlayerActor(a) { return !!(a && (a.isPlayer || a === PA() || a === CBZ.player)); }
  function playerArmed() { return !!(CBZ.cityHasGun && CBZ.cityHasGun()); }
  function armedOf(a) { return isPlayerActor(a) ? playerArmed() : !!(a && a.armed); }
  function lerpAngle(a, b, t) {
    if (CBZ.lerpAngle) return CBZ.lerpAngle(a, b, t);
    let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    return a + d * t;
  }
  // STABLE per-body jitter: the same person is always the quick one or the slow
  // one. Keyed on the NAME (a recycled crowd rig gets a new name, so a new
  // temperament) — a fresh die per decision is what makes crowds read fake.
  function hash01(a, salt) {
    const s = (a && a.name) || "";
    let h = 2166136261 ^ (salt | 0);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  }

  // ============================================================
  //  THE STREET'S ARCHETYPE. The brain's generic civilian, tuned to a city
  //  where half the pavement has a phone out: more gawkers, fewer ducking for
  //  cover (there is no trained instinct to find a wall — people RUN).
  // ============================================================
  let _defined = false;
  function defineOnce() {
    const b = BR();
    if (_defined || !b || !b.define) return;
    _defined = true;
    b.define("pedestrian", Object.assign({}, b.archetype("civilian"), {
      viewDist: 30,
      witness: { flee: 0.32, film: 0.2, report: 0.2, intervene: 0.05, cower: 0.12, ignore: 0.14, cheer: 0 },
      threat: { cover: -0.25, flee: 0.05 },
    }));
  }

  // ============================================================
  //  WHO A STREET BODY IS, TO THE BRAIN
  // ============================================================
  function isCrew(p) { return !!(p.companion || p.recruited || p.faction === "player" || p._compoundCrew); }
  function archOf(p) {
    if (isCrew(p)) return "crew";
    if (p.gang) return "ganger";
    if (p.milRank || p.kind === "military" || p.organization) return "soldier";
    return "pedestrian";
  }
  function sideOf(p) {
    if (isCrew(p)) return "player";
    if (p.gang) return "gang:" + p.gang;
    if (p.organization) return "org:" + p.organization;
    return "civilians";
  }
  function groupOf(p) {                        // clique == morale group (a body of people)
    if (p._compoundCrew) return "compound:" + p._compoundCrew;
    if (isCrew(p)) return "crew:player";
    if (p.gang) return "gang:" + p.gang;
    if (p.organization) return "org:" + p.organization;
    if (p.cliqueId) return "clq:" + p.cliqueId;
    return null;
  }
  function isLeader(p) {
    if (p.isBoss || p.rank === "boss") return true;
    if (p.gang && CBZ.cityGangById) { const G = CBZ.cityGangById(p.gang); if (G && G.boss === p) return true; }
    return false;
  }
  function personalityOf(p) {
    const T = CBZ.castTraits;
    const out = T && T.personality ? T.personality(p)
      : { courage: clamp01(0.2 + (p.aggr || 0.35) * 0.7), aggression: p.aggr || 0.35, discipline: 0.5, curiosity: 0.4, loyalty: 0.5 };
    // RANK IS NERVE: the brass are the last to break
    if (isLeader(p)) out.discipline = Math.max(out.discipline, 0.9);
    else if (p.rank === "lt" || p.rank === "enforcer") out.discipline = Math.max(out.discipline, 0.75);
    if (p.gang && CBZ.cityMemberLoyalty) out.loyalty = clamp01(CBZ.cityMemberLoyalty(p));
    crewNerve(p, out);
    return out;
  }
  // YOUR CREW'S NERVE IS WHAT YOU INVESTED (city/loyalty.js): a man you armed,
  // paid and stood up for holds when the set around him wavers; a warm body on
  // a default pistol is the first to fall back. Re-read every faction sync.
  function crewNerve(p, pr) {
    if (!isCrew(p) || !CBZ.cityLoyaltyOf) return;
    const l = clamp01(CBZ.cityLoyaltyOf(p));
    pr.loyalty = Math.max(pr.loyalty, l);
    if (p._cbCourage0 == null) p._cbCourage0 = pr.courage;
    pr.courage = clamp01(p._cbCourage0 + (l - 0.4) * 0.35);
  }

  function adopt(p) {
    const b = BR();
    if (!b || !p || p.dead || p.isPlayer || p.kind === "cop" || p._parked) return null;
    if (p._detailBrain || p._protUnit) return p._brain || null;   // the protection detail brain owns these bodies (brain_protection.js)
    const s = nerveOf(p)._cbSig;
    if (s && p._brain && p._brain.registered && s.name === p.name && s.gang === p.gang && s.crew === isCrew(p) &&
        s.cc === p._compoundCrew && s.clq === p.cliqueId && s.org === p.organization) return p._brain;
    defineOnce(); ensureExec();
    if (p._brain && p._brain.registered) { try { b.unregister(p); } catch (e) {} }
    if (s && s.name !== p.name) { p._cbCourage0 = null; p._feud = null; if (b.memory && b.memory.forget) { try { b.memory.forget(p); } catch (e) {} } }   // a new person in a recycled rig
    let rec = null;
    try {
      rec = b.register(p, archOf(p), { game: GAME, faction: sideOf(p), clique: groupOf(p), group: groupOf(p), leader: isLeader(p), personality: personalityOf(p) });
    } catch (e) { return null; }
    nerveOf(p)._cbSig = { name: p.name, gang: p.gang, crew: isCrew(p), cc: p._compoundCrew, clq: p.cliqueId, org: p.organization };
    return rec;
  }
  function release(p) {
    const b = BR();
    if (b && p && p._brain && p._brain.registered) { try { b.unregister(p); } catch (e) {} }
    if (p) nerveOf(p)._cbSig = null;
  }

  // ============================================================
  //  THE EXECUTOR — the brain's hands on a city body. It DECIDES nothing and
  //  EXECUTES nothing itself: a move is a ped.moveOrder (the CBZ.moves seam in
  //  peds.js move(): velocity, braking arrival, bounded turn, avoidance) and a
  //  facing is peds.js's held face request (turned at the motor's bounded rate).
  // ============================================================
  // a held facing through peds.js (cityPedFaceYaw -> move()'s motor turn);
  // the node sims have no peds.js, so there a partial lerp stands in
  function faceYaw(a, yaw, hold) {
    if (CBZ.cityPedFaceYaw) { CBZ.cityPedFaceYaw(a, yaw, hold || 0.6); return; }
    if (a.group) a.group.rotation.y = lerpAngle(a.group.rotation.y, yaw, 0.45);
  }
  function faceAt(a, x, z, hold) {
    const ap = posOf(a); if (!ap) return;
    const dx = x - ap.x, dz = z - ap.z;
    if (dx * dx + dz * dz < 0.01) return;
    faceYaw(a, Math.atan2(dx, dz), hold);
  }
  // the brain's move order: re-stamped every call; peds.js drops an order its
  // owner stopped re-issuing after 0.5 s, so a forgotten body never walks on
  function order(a, x, z, speed, stop) {
    let o = a.moveOrder;
    if (!o || !o._cb) o = a.moveOrder = { _cb: true, x: 0, z: 0, speed: 0, stop: 0.4, face: null, strafe: false, vffX: 0, vffZ: 0, leg: false, t: 0 };
    o.x = x; o.z = z; o.speed = speed; o.stop = stop; o.t = CBZ.now || 0;
    return o;
  }
  function dropOrder(a) { if (a && a.moveOrder && a.moveOrder._cb) a.moveOrder = null; }
  const EXEC = {
    moveTo: function (a, x, z, opts) {
      if (!a || a.dead) return false;
      let sp = opts && (opts.speedMps != null ? opts.speedMps : opts.speed);
      const base = a.baseSpeed || 1.5;
      if (typeof sp !== "number") sp = sp === "sprint" ? base * 2.4 : sp === "run" ? base * 2.2 : sp === "jog" ? base * 1.6 : base;
      order(a, x, z, sp, opts && opts.arrive != null ? Math.max(0.2, opts.arrive) : 0.4);
      if (opts && opts.flee) a.state = "flee";
      else if (a.state === "idle" || a.state === "sit") a.state = "walk";
      a.pause = 0;
      return true;
    },
    stop: function (a) {
      if (!a) return false;
      dropOrder(a);
      a.speed = 0; a.path = null; a.finalGoal = null;
      if (a.target && a.target.set && a.pos) a.target.set(a.pos.x, 0, a.pos.z);
      if (a.state !== "surrender" && a.state !== "sit") a.state = "idle";
      return true;
    },
    // NO 180-degree SNAPS: a held face request the motor turns at its bounded rate
    face: function (a, x, z) {
      if (!a || !a.pos) return false;
      faceAt(a, x, z, 0.6);
      return true;
    },
    posture: function (a, p) {
      if (!a) return false;
      if (p === "cower" || p === "crouch" || p === "kneel" || p === "prone") {
        a.poseCower = Math.max(a.poseCower || 0, 1.4);
        EXEC.stop(a);
      } else if (p === "handsUp") {
        if (!(CBZ.cityMarkGunpoint && CBZ.cityMarkGunpoint(a, 1.6))) { a.poseCower = Math.max(a.poseCower || 0, 1.2); EXEC.stop(a); }
      } else if (p === "aim") {
        a.poseAimBack = !!a.armed;
      } else if (p === "stand") {
        a.poseCower = 0; if (!a._covered) a.poseHandsUp = false; a.poseAimBack = false;
      }
      return true;
    },
    say: function (a, line, opts) {
      if (!(CBZ.citySay && a && a.group)) return false;
      CBZ.citySay(a, line, (opts && opts.color) || null, (opts && opts.secs) || 2.2);
      return true;
    },
    // The city's own verb is its melee: a ped with a rage runs the combat_iq
    // beat inside move()/npcAttack. "shove" has no NPC-side animation in this
    // game yet (VERBS lead) — the fallback squares up and says it.
    verb: function (name, a, b, opts) {
      if (!a || a.dead || !b || b.dead) return false;
      const bp = posOf(b);
      if (name === "punch" || name === "attack" || name === "fight") {
        a.rage = b; a.state = "fight"; if (a.target && a.target.set && bp) a.target.set(bp.x, 0, bp.z);
        return true;
      }
      if (name === "shove") {
        a.state = "confront"; if (a.target && a.target.set && bp) a.target.set(bp.x, 0, bp.z);
        nerveOf(a)._cbShoveT = 2.5;
        vsay(a, "warn", b);
        return true;
      }
      return false;
    },
  };
  let _execFor = null;
  function ensureExec() {
    const b = BR();
    if (!b || _execFor === b || !b.act || !b.act.use) return;
    try { b.act.use(GAME, EXEC); _execFor = b; } catch (e) {}
    try { if (b.threat && b.threat.setCapability) b.threat.setCapability(capabilityOf, GAME); } catch (e) {}
  }
  function say(a, line, secs, color) {
    const b = BR();
    if (b && b.act && b.act.say) { try { if (b.act.say(a, line, { secs: secs || 2.2, color: color || null })) return; } catch (e) {} }
    else EXEC.say(a, line, { secs: secs, color: color });
  }

  // THE WORDS ARE CBZ.voice's (systems/voice.js): one picker for the street
  function vsay(a, topic, by) { if (CBZ.voice) CBZ.voice.say(a, topic, { by: by || null, force: true }); }

  // ============================================================
  //  REACTION TIMING — no same-frame crowds.
  //  Delay = how far the news has to travel + how long THIS person takes to
  //  process it + a stable per-body offset. A blast beside you is a reflex
  //  (~0.1 s); a shot heard across a plaza is a turn-and-look first.
  // ============================================================
  function reactDelay(p, dist, loud) {
    const pr = (p._brain && p._brain.personality) || {};
    let d = (loud ? 0.08 : 0.18) + Math.min(0.9, dist / 55) + hash01(p, 0x7EAC) * 0.5;
    d += (1 - (pr.discipline == null ? 0.5 : pr.discipline)) * 0.12;
    if (p.state === "chat" || p.state === "sit" || (p.char && p.char.sitting)) d += 0.3;   // mid-something
    return d;
  }

  // Priority for the dwell rule: a held reaction may only be cut short by a
  // MORE urgent one.
  const PRI = { ignore: 0, cheer: 0, hold: 0, stare: 0, stop: 0, watch: 1, film: 1, report: 1, intervene: 2, fight: 2, "fight-confront": 2,
    comply: 3, cover: 3, freeze: 3, cower: 3, flee: 4, hide: 4, surrender: 5 };
  function holding(p, t) { return !!(p._cbResp && t < (p._cbUntil || 0)); }
  function hold(p, resp, secs) { p._cbResp = resp; p._cbUntil = now() + secs; p._reactHold = secs; }

  // ============================================================
  //  PERFORM a response on a city body. th = { x, z, src, armed }.
  //  Returns true when the body is busy with it.
  // ============================================================
  // WHO HAS STARTED RUNNING RUNS. The threat is asked again every second or two,
  // and "get down" is often a hair better than "run": he stopped dead, crouched
  // for a second, was sent running again, and crouched again, all the way down the
  // street (npc-trace, Frontier: flee > idle > walk > flee). peds.js fleeFrom says
  // how long a run is.
  function running(p) { return p.state === "flee" && (p._fleeTill || 0) > (CBZ.now || 0); }
  const B0 = () => (CBZ.CITY && CBZ.CITY.aggro) || {};
  function perform(p, resp, th) {
    if ((resp === "film" || resp === "watch" || resp === "stop" || resp === "stare") && CBZ.mob?.roadResponse?.(p)) return false;
    const t = now();
    const cur = p._cbResp;
    if (holding(p, t) && resp !== cur && (PRI[resp] || 0) <= (PRI[cur] || 0)) return true;   // DWELL
    const src = th.src && !th.src.dead ? th.src : null;
    switch (resp) {
      case "flee": {
        if (cur === "flee" && holding(p, t)) return true;            // committed to the route
        p.rage = null;
        if (CBZ.cityFleeFrom) CBZ.cityFleeFrom(p, th.x, th.z); else p.state = "flee";
        p.fear = Math.max(p.fear || 0, 6);
        // the body who saw the gun and ran: sometimes "He's got a gun!"; always
        // news to the people who see him run (CBZ.voice's sight contagion)
        if (CBZ.voice && src) CBZ.voice.react(p, th.armed ? "seeGun" : "seeRun", { by: src, how: "sprint", why: th.armed ? "gun" : null, ring: 0 });
        // CONTAGION: a runner is itself news — the panic field it raises is
        // what the NEXT body's morale reads (threat()).
        if (CBZ.cityPanicRaise) CBZ.cityPanicRaise(p.pos.x, p.pos.z, 0.55);
        hold(p, "flee", 1.9 + hash01(p, 0xF1EE) * 1.4);
        return true;
      }
      case "freeze": case "cower": {
        if (running(p)) { hold(p, "flee", 0.6); return true; }
        EXEC.posture(p, "cower");
        p.pause = Math.max(p.pause || 0, 1.2);
        hold(p, "cower", 1.2 + hash01(p, 0xC0E4) * 1.2);
        p._cbAfter = "flee"; nerveOf(p)._cbAfterX = th.x; nerveOf(p)._cbAfterZ = th.z;   // after the cringe, they run
        return true;
      }
      case "cover": {
        // a civilian has no drill for cover: head down and away from it
        if (running(p)) { hold(p, "flee", 0.6); return true; }
        EXEC.posture(p, "cower");
        hold(p, "cover", 0.9 + hash01(p, 0xC0FE) * 0.6);
        p._cbAfter = "flee"; nerveOf(p)._cbAfterX = th.x; nerveOf(p)._cbAfterZ = th.z;
        return true;
      }
      case "surrender": case "comply": {
        if (CBZ.cityMarkGunpoint && CBZ.cityMarkGunpoint(p, 1.8)) { hold(p, resp, 1.8); return true; }
        return perform(p, "freeze", th);
      }
      case "hold": {
        // standing his ground: against a GUN that is the discipline's
        // armed-threat (it must persist past his sustain beat to draw; one
        // bang is a look). Against fists the gun stays on the belt.
        // (a man of his own side with his gun out is not a threat to him:
        // CBZ.gunDiscipline.sameSide)
        const GDs = CBZ.gunDiscipline;
        if (th.armed && GDs && !(GDs.sameSide && GDs.sameSide(p, th.source || src))) GDs.trigger(p, "armed-threat", 2);
        EXEC.posture(p, "aim"); hold(p, "hold", 1.2);
        return true;
      }
      case "fight": {
        if (!src) return false;
        if (CBZ.ownHouse && CBZ.ownHouse(p, src) === "house") return perform(p, "freeze", th);        // (his own people: city/ownhouse.js)
        const sp = posOf(src);
        // SQUARING UP IS NOT SWINGING: an unarmed, merely bold body closes and
        // threatens first (confront) and only commits once that dwell lapses
        // with the threat still there. The truly violent go straight in.
        if (!p.armed && (p.aggr || 0) < (B0().crook || 0.72) && !(t - (nerveOf(p)._cbConfrontT || -1e9) < 6)) {
          p.state = "confront"; if (p.target && p.target.set && sp) p.target.set(sp.x, 0, sp.z);
          nerveOf(p)._cbConfrontT = t;
          hold(p, "fight-confront", 1.4 + hash01(p, 0xCF) * 1.2);
          return true;
        }
        p.rage = src; p.state = "fight";
        if (p.target && p.target.set && sp) p.target.set(sp.x, 0, sp.z);
        hold(p, "fight", 2.5);
        return true;
      }
      case "intervene": {
        if (!src) return false;
        if (CBZ.ownHouse && CBZ.ownHouse(p, src) === "house") return perform(p, "freeze", th);
        const sp = posOf(src);
        EXEC.face(p, sp.x, sp.z);
        const pr = (p._brain && p._brain.personality) || {};
        // a TOUGH one steps in (fists for fists); an ordinary brave one shouts
        if ((pr.courage || 0) > 0.72 && (p.armed || !th.armed)) {
          if (!th.armed) holster(p);
          p.rage = src; p.state = "fight";
          hold(p, "intervene", 3);
        } else {
          p.state = "confront"; if (p.target && p.target.set) p.target.set(sp.x, 0, sp.z);
          hold(p, "intervene", 2.2);
        }
        vsay(p, "stop", src);
        return true;
      }
      case "watch": return watch(p, th.x, th.z, src, null);
      case "film": {
        EXEC.stop(p); p.state = "film";
        EXEC.face(p, th.x, th.z);
        hold(p, "film", 2.8 + hash01(p, 0xF11A) * 2.6);
        return true;
      }
      case "report": {
        beginReport(p);
        hold(p, "report", 1.0);
        return true;
      }
      case "cheer": {
        EXEC.face(p, th.x, th.z);
        hold(p, "cheer", 1.5);
        return true;
      }
    }
    return false;
  }

  // ============================================================
  //  WITNESS REPORTING. The brain decides WHETHER and WHEN (witness.reportAt,
  //  pumped by brain.clock); the city body shows HOW: a phone at the ear with
  //  the shoulder turned, or a run to a cop on the block. The two stay in step
  //  by holding reportAt to the end of the visible call; the brain's onReport
  //  is the landing, and the CITY LAW router turns it into stars / dispatch.
  // ============================================================
  function nearestCop(x, z, maxd) {
    let best = null, bd = maxd * maxd;
    const cops = CBZ.cityCops || [];
    for (let i = 0; i < cops.length; i++) {
      const c = cops[i]; if (!c || c.dead || !c.pos) continue;
      const dd = (c.pos.x - x) * (c.pos.x - x) + (c.pos.z - z) * (c.pos.z - z);
      if (dd < bd) { bd = dd; best = c; }
    }
    return best;
  }
  function witnessOf(p) { return p && p._brain && p._brain.witness || null; }
  function callLive(w) { return !!(w && w.reportAt != null && !w.reported && !w.cancelled); }
  function beginReport(p) {
    const w = witnessOf(p);
    if (p.reportState || !callLive(w)) return false;
    const rel = p.relPlayer;
    const vendetta = !!(rel && rel.grudge > 40 && isPlayerActor(w.perp));
    const cop = nearestCop(p.pos.x, p.pos.z, 90);
    const dCop = cop ? Math.hypot(cop.pos.x - p.pos.x, cop.pos.z - p.pos.z) : 1e9;
    const t = now();
    // THE STREET REMEMBERS: a grudge witness with a cop on the block marches
    // over and points you out in person; others take the cop if he's close.
    if (cop && (vendetta ? dCop < 40 : (dCop < 45 && hash01(p, 0xC09) < 0.7))) {
      p.reportState = "run"; p.reportTarget = cop; p.reportT = 16;
      p._vendetta = vendetta;
      w.reportAt = t + 16;                                   // lands on arrival (tickReport)
      if (vendetta) say(p, "Officer! OFFICER!", 2.2, "#ffd27b");
    } else {
      p.reportState = "phone"; p.reportTarget = null;
      const dial = 2.6 + hash01(p, 0xD1A1) * 2.2;
      p.reportT = dial;
      w.reportAt = Math.max(w.reportAt, t + dial);            // nobody finishes a call before they've dialled
      EXEC.stop(p);
    }
    return true;
  }
  // the brain says the call went through (or the body reached the cop)
  function landVisual(p, report) {
    if (!p) return;
    if (isPlayerActor(report && report.perp)) {
      if (p._vendetta) {
        p.posePoint = 1.4;
        const P = CBZ.player;
        if (P && !P.dead) faceAt(p, P.pos.x, P.pos.z, 1.5);
        say(p, "Right there. That's the one.", 2.4, "#ffd27b");
        if (CBZ.city && CBZ.city.note) CBZ.city.note("" + p.name + " pointed you out to the law!", 1.8);
      } else if (CBZ.city && CBZ.city.note) CBZ.city.note("" + p.name + " reported you!", 1.5);
    }
    p._vendetta = false;
    p.witnessSev = 0; p.witnessType = null;
    p.callT = 8;
    endVisual(p);
  }
  function endVisual(p) {
    if (CBZ.cityEndReportVisual) CBZ.cityEndReportVisual(p);
    else { p.reportState = null; p.reportTarget = null; p.reportT = 0; }
  }
  // a report is STOPPED: scared off the phone, knocked out, killed, bribed.
  function cancelWitness(p, why) {
    const b = BR();
    if (b && b.social && b.social.silence) { try { b.social.silence(p, why || "stopped"); } catch (e) {} }
    if (p && p.reportState) endVisual(p);
  }
  // per-think step of a visible report; true while the body is busy with it
  function tickReport(p) {
    if (!p.reportState) return false;
    const w = witnessOf(p);
    if (!callLive(w)) { endVisual(p); return false; }
    const t = now();
    if (p.reportState === "phone") {
      p.state = "film"; p.speed = 0;
      // SNITCH BODY LANGUAGE: nobody phones the police while staring the man
      // down — half turned away, talking low (peds.js's tell block adds the
      // over-the-shoulder glance). Which shoulder is the body's own.
      const P = CBZ.player;
      if (P && p.group) {
        const face = Math.atan2(P.pos.x - p.pos.x, P.pos.z - p.pos.z);
        if (p._snitchTurn == null) p._snitchTurn = (hash01(p, 0x5117) < 0.5 ? -1 : 1) * (0.80 + hash01(p, 0x5118) * 0.34);
        faceYaw(p, face + p._snitchTurn, 0.5);
      }
      return true;
    }
    if (p.reportState === "run") {
      let c = p.reportTarget;
      if (!c || c.dead) {
        c = nearestCop(p.pos.x, p.pos.z, 70); p.reportTarget = c;
        if (!c) { p.reportState = "phone"; w.reportAt = Math.max(t, w.reportAt - 13); return true; }   // no cop left: dial instead
      }
      p.state = "walk";
      if (p.target && p.target.set) p.target.set(c.pos.x, 0, c.pos.z);
      p.speed = (p.baseSpeed || 1.5) * 2.0;
      if (Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z) < 3.2) {       // told him in person: it lands now
        const b = BR();
        if (b && b.social && b.social.fileNow) b.social.fileNow(p); else w.reportAt = Math.min(w.reportAt, t);
      }
      return true;
    }
    return false;
  }

  // ============================================================
  //  THE CITY'S OMERTA — what the brain can't know about this street: on gang
  //  turf nobody calls 911, a set never rats its own block, a clean rich block
  //  calls fast, a hardwired snitch rats anywhere. Applied as the chance a
  //  scheduled call SURVIVES (the brain decided to call; the street talks
  //  them out of it), so the brain's table still does the choosing.
  // ============================================================
  function keepCall(p, crime) {
    const hood = CBZ.cityGangOf ? CBZ.cityGangOf(crime.x, crime.z) : null;
    const sn = p.snitch == null ? 0.3 : p.snitch;
    if (sn > 0.85) return 1;                              // a dedicated snitch rats anywhere
    const rel = p.relPlayer;
    if (rel && rel.grudge > 40 && isPlayerActor(crime.perp)) return 1;   // revenge beats the code
    let k = 0.75 + (sn - 0.3) * 0.6 + (0.55 - (p.aggr == null ? 0.35 : p.aggr)) * 0.3;
    if (hood) { k *= 0.4; if (p.gang && p.gang === hood.id) k = 0; }
    if (p.gang) k *= 0.35;
    if (!hood && (p.wealth || 0) > 0.65) k = Math.min(1, k * 1.3);
    return clamp01(k);
  }

  // ============================================================
  //  CRIME → WITNESSES. Severity arrives in the city's heat units (35 petty ..
  //  250 murder); the brain wants 0..1 on the law router's scale (heat/160),
  //  and the raw heat rides along in opts. `perp` defaults to the player — an
  //  NPC crime MUST pass its NPC (the old tagger blamed the player for every
  //  rampage and NPC robbery in earshot).
  // ============================================================
  const _crimeInfo = { x: 0, z: 0, perp: null };
  function loudOf(kind) {
    const k = String(kind || "");
    return /shoot|shot|gun|active|murder|spree/i.test(k) ? 48 : /explo|bomb|blast/i.test(k) ? 120 : 0;
  }
  function crime(kind, x, z, perp, heat) {
    const b = BR();
    if (!b || !b.social || !b.social.crimeOf) return -1;
    perp = perp || PA() || null;
    const am = heat || 40, t = now(), loud = loudOf(kind);
    // bare fists: whoever would have run from it, or cringed, stands and watches
    // (who he is still decides whether he calls it in)
    const fists = kind === "assault" && perp && (isPlayerActor(perp) ? playerWeapon() === "none" : !armedOf(perp));
    const lies = RINGS.some(function (F) { return F.down && !F.over && t - F.t0 < 1 && Math.hypot(F.x - x, F.z - z) < 6; }), bang = loud >= 48 && !lies;      // (a man fallen, or run down, is no shooting: gather, above)
    if (fists) blow(perp, null, x, z);
    else if (bang) for (const F of RINGS) F.over = true;       // (a gun: nobody stands round that)
    const ev = b.social.crimeOf(kind || "crime", x, z, perp, clamp01(am / 160), { heat: am, type: kind || "crime", game: GAME, loud: loud });
    return tell({ ev: ev, by: perp, size: am, witness: true, am: am, fists: !!fists, lies: lies, bang: bang, list: null, i: 0 });
  }
  // what a new witness does about it (w: his record), by what the city knows of him and of the place
  function toldOf(q, p, w) {
    const b = BR(), x = q.ev.x, z = q.ev.z, kind = q.ev.kind, am = q.am;
    _crimeInfo.x = x; _crimeInfo.z = z; _crimeInfo.perp = q.ev.perp;
    if (callLive(w) && hash01(p, 0x0E17A + ((q.ev.t * 7) | 0)) >= keepCall(p, _crimeInfo)) {
      try { b.social.silence(p, "omerta"); } catch (e) {}
      // HE KEEPS HIS MOUTH SHUT; HE STILL SAW IT. The silence cancelled the whole
      // record, and with it what he does: on a gang's block, where nobody calls,
      // people strolled on past a gun going off two metres from them
      w.cancelled = false; w.reportAt = null;
    }
    const wd = Math.hypot(p.pos.x - x, p.pos.z - z);
    if (q.lies) { if (w.response !== "intervene" && w.response !== "ignore") w.response = "watch"; if (w.perp) p.mem = w.perp; p.witnessType = kind; p.witnessSev = Math.max(p.witnessSev || 0, am); return; }
    if (q.fists && w.response !== "intervene" && w.response !== "ignore" && wd > 0.5) w.response = "watch";      // (callers phone from the ring)
    // a gun going off twenty metres away is nothing to film, or to walk on past
    else if (q.bang && wd < 22 && (w.response === "film" || w.response === "ignore" || w.response === "cheer" || w.response === "report") && archOf(p) === "pedestrian") w.response = "flee";
    // mirror onto the fields the rest of the city reads (candidacy "they
    // watched you do it", speech's ear, vips/scene gates)
    if (w.perp) p.mem = w.perp;
    if (am >= (p.witnessSev || 0)) p.witnessType = kind;
    p.witnessSev = Math.max(p.witnessSev || 0, am);
    if (q.fists && wd > 0.5) return;      // (something to see, or to walk on past: nothing to be afraid of. The one who is hit is told by peds.js struck)
    p.alarmed = Math.max(p.alarmed || 0, 5);
    p.fear = Math.min(10, (p.fear || 0) + 1.5);
  }

  /* NEWS GOES OUT FROM WHERE IT HAPPENED. Every shot asked two hundred people three times over, in the step of the shot itself,
     what they had heard and what they had seen, and for most of them that is a ray through the town. Now a crime and a bang are
     written down, and from the next step on the people round it are asked, the near ones first, ASK a step for each piece of
     news: the last of them knows within a fifth of a second, which is before he would have turned his head (reactDelay).
     The same news again that is not on its way yet is no second piece of news: a rifle held on is ten shots a second. */
  const NEWS = [], ASK = 48, OUT = [14, 28, 48, Infinity];
  let newsNo = 0;
  function tell(q) {
    for (const o of NEWS) if (!o.list && o.witness === q.witness && o.ev.kind === q.ev.kind && o.by === q.by && o.lies === q.lies && Math.hypot(o.ev.x - q.ev.x, o.ev.z - q.ev.z) < 3) {
      if (q.size >= o.size) { o.ev = q.ev; o.size = q.size; o.am = q.am; o.fists = q.fists; o.bang = q.bang; } else o.ev.t = q.ev.t;
      return 0;
    }
    NEWS.push(q); return 0;
  }
  function gatherEars(q) {
    const b = BR(), ev = q.ev, peds = CBZ.cityPeds || [], r2 = Math.pow(q.witness ? 75 : ev.R, 2), no = q.no = ++newsNo;
    // adopt every body that could plausibly be a witness first: the brain only
    // iterates REGISTERED actors, and a far body that hasn't thought since it
    // spawned is still a pair of eyes.
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i]; if (!p) continue;
      nerveOf(p)._cbNews = no; if (p.dead || p.vendor) continue;
      const dx = p.pos.x - ev.x, dz = p.pos.z - ev.z;
      if (dx * dx + dz * dz < r2) adopt(p);
    }
    const all = b.near(ev.x, ev.z, ev.R, []), L = q.list = []; let from = -1;
    for (const to of OUT) { for (const o of all) { const a = o.actor.pos, d = a ? Math.hypot(a.x - ev.x, a.z - ev.z) : 0; if (d > from && d <= to) L.push(o); } from = to; }
  }
  function spread() {
    if (!NEWS.length) return;
    const b = BR(); if (!b) { NEWS.length = 0; return; }
    let left = ASK * NEWS.length;
    while (left > 0 && NEWS.length) {
      const q = NEWS[0]; if (!q.list) gatherEars(q);
      for (; left > 0 && q.i < q.list.length; left--) {
        const o = q.list[q.i++], p = o.actor; if (!o.registered) continue;
        try {
          if (!q.witness) b.perception.hears(q.ev, o);
          else if (b.social.witness(q.ev, o) && nerveOf(p)._cbNews === q.no) toldOf(q, p, o.witness);
        } catch (e) {}
      }
      if (q.i >= q.list.length) NEWS.shift();
    }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(33.94, spread);      // (behind the brain's clock, before anybody thinks)

  // A WITNESS OF ONE: a single body decides to report the perp on its own (a
  // grudge-holder's revenge). HARNESS TRAP: the contract has no "accuse" — this
  // rides social.crime's victim rule (the victim is always a witness and calls
  // with >= 0.8 odds) with a zero-width sight disc at the accuser's feet, so
  // nobody else is drawn in. Core request: social.accuse(witness, perp, kind, sev).
  const _accOpts = { victim: null, sightRange: 0.01, loud: 0, heat: 0, type: null, game: GAME };
  function accuse(p, perp, kind, heat) {
    const b = BR();
    if (!b || !b.social || !p || !perp || !adopt(p)) return false;
    if (b.social.accuse) { try { return !!b.social.accuse(p, perp, kind, clamp01((heat || 60) / 160)); } catch (e) { return false; } }
    _accOpts.victim = p; _accOpts.heat = heat || 60; _accOpts.type = kind || "assault";
    try { b.social.crime(kind || "assault", p.pos.x, p.pos.z, perp, clamp01((heat || 60) / 160), _accOpts); } catch (e) { return false; }
    _accOpts.victim = null;
    return !!(witnessOf(p) && witnessOf(p).perp === perp);
  }

  // SOMEBODY LIES THERE DEAD and nobody knows who did it (city/thedead.js): one finder, no culprit, the same call
  function found(p, body) {
    const b = BR(); if (!b || !b.social || !b.social.accuse || !p || !body || !adopt(p)) return false;
    return !!b.social.accuse(p, null, "corpse", 0.4, { delay: 5 + hash01(p, 0xDEAD) * 4, x: body.pos.x, z: body.pos.z, game: GAME, type: "corpse", heat: 0, corpse: body });
  }

  // ============================================================
  //  LOUD EVENTS → HEARING. A gunshot/blast/body-drop is a NOISE the brain
  //  delivers to everyone in earshot (cops included: the law router reads the
  //  same heard record). The street's reaction comes later, in think(), after
  //  each body's own delay. A blast seat is the one reflex: nobody walks into
  //  a fresh fireball, and nobody needs half a second to know it.
  // ============================================================
  function hearBang(x, z, radius, kind, src) {
    const b = BR();
    if (!b || !b.perception || !b.perception.noiseOf) return -1;
    return tell({ ev: b.perception.noiseOf(x, z, radius, kind, src || null), by: src || null, size: radius, witness: false, lies: false, list: null, i: 0 });
  }

  // ============================================================
  //  THREAT → RESPONSE through the brain, with the panic field as morale.
  // ============================================================
  const _th = { source: null, x: 0, z: 0, armed: false, aimingAtMe: false, distance: 0, kind: "", authority: false,
    weapon: null, reloading: false, yaw: null };
  /* THE PLAYER AS A SHOOTER (CBZ.brain.threat is weapon-aware: against a gun
     only a gun fights; a blade only inside 3.5 m while the gun reloads or
     points away). What the player holds, whether he is reloading, where the
     gun points. */
  let _aimV = null;
  function playerAimYaw() {
    try {
      if (CBZ.playerAimDir && typeof THREE !== "undefined") {
        _aimV = _aimV || new THREE.Vector3();
        CBZ.playerAimDir(_aimV);
        if (_aimV.x || _aimV.z) return Math.atan2(_aimV.x, _aimV.z);
      }
    } catch (e) {}
    const P = CBZ.player;
    return P && P.yaw != null ? P.yaw : null;
  }
  function playerWeapon() {
    if (playerArmed()) return "gun";
    return g.cityMeleeWeapon ? "melee" : "none";
  }
  // for CBZ.brain.threat.capability: the city answers for the player; a ped's
  // own fields (armed / weapon / a holstered gun) the core reads itself
  function capabilityOf(a) {
    if (!a || !econ()) return null;
    return isPlayerActor(a) ? playerWeapon() : null;
  }
  function fillShooter(th, src) {
    th.weapon = null; th.reloading = false; th.yaw = null;
    if (src && isPlayerActor(src)) {
      th.weapon = playerWeapon();
      th.reloading = !!(CBZ.fps && CBZ.fps.reloading > 0);
      th.yaw = playerAimYaw();
    }
    return th;
  }
  function respond(p, src, x, z, armed, aiming, kind) {
    const b = BR();
    if (!b || !b.threat || !b.threat.respond) return null;
    _th.source = src || null; _th.x = x; _th.z = z; _th.armed = !!armed; _th.aimingAtMe = !!aiming;
    // the city's "aiming" is a gun's cone actually swung onto him (the player's
    // camera, a raging ped): pointed at HIM, so even his ex-boss means it
    _th.hostile = !!aiming || !!(src && src.rage === p);
    _th.distance = Math.hypot(p.pos.x - x, p.pos.z - z); _th.kind = kind || (armed ? "armed" : "unarmed");
    fillShooter(_th, src);
    // a threat flagged armed with no source to read is a gun (a shot, a muzzle)
    if (!_th.weapon && armed && !src) _th.weapon = "gun";
    // ONE RUNNER SETS OTHERS RUNNING: the local panic field (every bolt raises
    // it, it forgets in ~7 s) is suppression on this body's nerve.
    // Raised TOWARD a level set by the field, never stacked per call: think()
    // asks at ~15 Hz and the answer must not depend on how often it asked.
    if (b.morale && b.morale.rattle && CBZ.cityPanicAt && p._brain) {
      const want = Math.min(0.6, CBZ.cityPanicAt(p.pos.x, p.pos.z) * 0.25);
      if (want > p._brain.rattle + 0.01) { try { b.morale.rattle(p, want - p._brain.rattle); } catch (e) {} }
    }
    try { return b.threat.respond(p, _th); } catch (e) { return null; }
  }
  const _pth = { x: 0, z: 0, src: null, armed: false };
  function setTh(o, x, z, src, armed) { o.x = x; o.z = z; o.src = src || null; o.armed = !!armed; return o; }
  // think()'s threatened branch: src/x/z = the threat. Returns true when the
  // brain handled the tick.
  function threat(p, src, x, z, armed, aiming, kind) {
    if (!p || p._stormer) return false;
    if (!adopt(p)) return false;
    const t = now();
    // a fresh threat (new source, or a stale one) waits out a reaction delay
    if (p._cbThreatSrc !== src || !(t - (nerveOf(p)._cbThreatT || -1e9) < 6)) {
      p._cbThreatSrc = src; nerveOf(p)._cbThreatT = t;
      nerveOf(p)._cbThreatAt = t + reactDelay(p, Math.hypot(p.pos.x - x, p.pos.z - z), false);
    }
    nerveOf(p)._cbThreatT = t;
    if (t < nerveOf(p)._cbThreatAt) return holding(p, t);
    if (holding(p, t)) {
      if (p._cbResp === "film") {
        // THE GUN WALKS TOWARDS THE GAWKER: filming holds out to 7 m; once
        // broken it is a flee, never back to filming (hysteresis).
        if (Math.hypot(p.pos.x - x, p.pos.z - z) < 7) return perform(p, "flee", setTh(_pth, x, z, src, armed));
        p.speed = 0; EXEC.face(p, x, z);
        return true;
      }
      if (p._cbResp !== "fight-confront") return true;
    }
    const r = respond(p, src, x, z, armed, aiming, kind);
    if (!r || r === "ignore") return false;
    // the gawker is a civilian answer the threat scorer doesn't have: a curious
    // body far enough from a gun stops to film it instead of bolting
    if (r === "flee" && !aiming && p._brain && p._brain.personality.curiosity > 0.55 &&
        Math.hypot(p.pos.x - x, p.pos.z - z) > 15 && (p.fear || 0) < 7 && p.kind !== "security") {
      return perform(p, "film", setTh(_pth, x, z, src, armed));
    }
    return perform(p, r, setTh(_pth, x, z, src, armed));
  }

  // ============================================================
  //  A MAN WALKED PAST IN CUFFS (systems/cuffedplayer.js). He is not a threat
  //  (systems/brain.js reads cuffs as "none"), so nobody runs and nobody
  //  screams. The street does what a street does: about half the people near
  //  him stop, turn and look; one who is right on top of him steps back out
  //  of his way first. Now and then somebody says something — one short line,
  //  over their head, never more than one every ~8 s on the whole street.
  //  A body raging at him lets it go: there is no fight in a cuffed man.
  // ============================================================
  const CUF = { lineT: -1e9, onT: -1, seenT: -1 };
  const _cufO = { dist: 0, rival: false, aggression: 0, guardNear: true, sinceLine: 0, sinceCheap: 0, sinceSteal: 0, roll: 1, canSteal: false };
  function playerCuffed() { return !!(CBZ.cuffedPlayer && CBZ.cuffedPlayer.on()); }
  function cuffedStare(p, t) {
    const C = CBZ.cuffedPlayer, P = CBZ.player;
    if (!P || !P.pos || !p.pos) return false;
    if (p.kind === "cop" || p.guard || p.companion || p.recruited || p.inCar || p.vendor || p.state === "flee" || p.state === "sit" || p.reportState) return false;
    const dx = P.pos.x - p.pos.x, dz = P.pos.z - p.pos.z, d = Math.hypot(dx, dz);
    if (d > 10 || d < 0.05) return false;
    if (t < (p._cbStareNext || 0)) return false;
    p._cbStareNext = t + 20 + hash01(p, 0x57A1) * 12;
    if (hash01(p, 0x57A2 + ((t / 20) | 0)) > 0.55) return false;            // not everyone looks
    if (d < 2.4) {
      // out of his way first: a step back, facing him
      p._cbStareBackT = t + 0.8;
      p._cbStareBX = p.pos.x - (dx / d) * 1.5; p._cbStareBZ = p.pos.z - (dz / d) * 1.5;
      order(p, p._cbStareBX, p._cbStareBZ, (p.baseSpeed || 1.5) * 0.8, 0.25);
    } else EXEC.stop(p);
    EXEC.face(p, P.pos.x, P.pos.z);
    hold(p, "stare", 2.2 + hash01(p, 0x57A3) * 2.4);
    _cufO.dist = d; _cufO.rival = false; _cufO.aggression = 0; _cufO.guardNear = true;
    _cufO.sinceLine = t - CUF.lineT; _cufO.roll = hash01(p, 0x57A4 + ((t * 3) | 0));
    _cufO.fade = C.novelty(t - CUF.onT);
    if (C.pickTreatment(_cufO) === "jeer") {
      CUF.lineT = t;
      say(p, C.pick(C.LINES.street, hash01(p, 0x57A5 + ((t * 7) | 0))), 1.8);
    }
    return true;
  }

  // ============================================================
  //  A FIGHT DRAWS A RING. Two people hitting each other with their fists used
  //  to be, to the street, a crime like a shooting: whoever happened to be
  //  facing it ran, or cringed, or filmed for three seconds, and everybody else
  //  walked on past it. Now they stop, turn, and stand round it, each at the
  //  distance he dares (3 m a bold man, 6 a timid one), step back when it
  //  comes at them, follow when it moves off, a few with a phone up, and drift
  //  away one by one some seconds after the last blow. A gun ends it at once.
  //    watch(p, x, z, by, victim)   systems/voice.js "watch" (every blow that
  //                                 lands: peds.js cityStruck) and crime() below
  // ============================================================
  const RINGS = [], RING_MAX = 16, RING_FRESH = 6;
  function ringOf(x, z, by, victim) {
    const t = now(); let F = null;
    for (let i = RINGS.length - 1; i >= 0; i--) {
      const q = RINGS[i];
      if (t - q.t > 20 || t < q.t0) { RINGS.splice(i, 1); continue; }
      if (!q.over && t - q.t < RING_FRESH && (q.by === by || q.victim === by || q.by === victim || Math.hypot(q.x - x, q.z - z) < 5)) F = q;
    }
    if (!F) RINGS.push(F = { x: x, z: z, t0: t, t: t, at: -1, by: null, victim: null, n: 0 });
    F.t = t; if (by) F.by = by; if (victim) F.victim = victim;
    return F;
  }
  // a bare-handed blow landed (peds.js struck, crime() above): there is a fight here, and it goes on
  function blow(by, victim, x, z) {
    if (!by || (isPlayerActor(by) ? playerWeapon() !== "none" : armedOf(by))) return;
    const p = posOf(victim) || posOf(by); if (x == null && !p) return;
    ringOf(x != null ? x : p.x, z != null ? z : p.z, by, victim);
  }
  /* IS THIS ONLY A FIST FIGHT? One man running sets everybody running who sees him
     (systems/voice.js): the man you had hit ran, and the whole street with him. With
     two men going at each other in plain sight people know what he runs from. */
  function fistsAt(x, z) {
    const t = now();
    for (const F of RINGS) if (!F.over && t - F.t < RING_FRESH && t >= F.t && Math.hypot(F.x - x, F.z - z) < 16) return true;
    return false;
  }
  /* SOMEBODY CAME DOWN OFF A ROOF, OR A CAR HIT HIM. No gun, nobody to run from:
     the street ran all the same, two seconds late, from a man lying in the road.
     What people do: duck at the thud, stand a moment, look; whoever is
     right beside him goes back a step or two; then they come in and stand in an arc three to five
     metres off. One goes down on a knee beside him, one gets on the phone. They stay a quarter of a minute
     and go their ways one by one. (The ring of a fight, above, with a man lying in it.) */
  const AID = [];
  function gather(x, z, victim, o) {
    const peds = CBZ.cityPeds || [], t = now(), F = ringOf(x, z, null, victim), near = [];
    if (F.down && t - F.t0 > 0.5) { F.t = t; return F.n; }
    F.down = true; F.over = false; F.x = x; F.z = z; F.by = null; F.at = -1;
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i]; if (!p || p === victim || p.dead || p.rage || p.ko > 0 || p.surrender || !p.pos || (!(o && o.y === null) && Math.abs((p.pos.y || 0) - ((o && o.y) || 0)) > 3)) continue;
      const d = Math.hypot(p.pos.x - x, p.pos.z - z); if (d > 22 || (d > 13 && hash01(p, 0x6A11 + ((x + z) | 0)) > 0.6)) continue;
      if (!watch(p, x, z, null, victim)) continue;
      const q = nerveOf(p), h = hash01(p, 0x6A12);
      q._cbRad = 2.9 + h * 2.3; q._cbFilm = q._cbFilm && d > 4; q._cbStay = 11 + hash01(p, 0x6A13) * 12;
      q._cbLook = t + 0.1 + Math.min(0.7, d / 30) + h * 0.35;                    // the thud: a tenth of a second beside him
      if (o && o.crash) { q._cbRad = Math.max(4.6, Math.min(9, d)) + h; if (o.look) q._cbStay = 2.5 + 3 * h; }      // (round a wreck they stand further off; at a dented wing they only look)
      q._cbDuck = d < 7 ? 0.28 + 0.2 * h : 0; q._cbFroze = 0.5 + 1.3 * hash01(p, 0x6A14); q._cbHelp = 0;
      p._cbUntil = Math.max(p._cbUntil, t + q._cbStay);
      near.push({ p: p, d: d + (p.gang ? 6 : 0) + (p.aggr || 0) * 5 });
    }
    near.sort(function (a, b) { return a.d - b.d; });
    if (near[0] && near[0].d < 16 && !(o && o.crash)) { nerveOf(near[0].p)._cbHelp = 1; nerveOf(near[0].p)._cbRad = 2; nerveOf(near[0].p)._cbFilm = false; AID.push({ p: near[0].p, F: F, v: victim, t: 0, at: 0 }); }
    if (near[1] && !(o && o.quiet)) { nerveOf(near[1].p)._cbHelp = 2; nerveOf(near[1].p)._cbFilm = false; AID.push({ p: near[1].p, F: F, v: victim, t: 0, at: 0 }); }
    return near.length;
  }
  /* THE ONES WHOSE JOB IT IS do not look on either (three policemen and a man in a suit stood beside a bomb crater for a quarter of a
     minute, unmoved): the gun is out, the face to it; those who are free to go, go towards it, one after another. */
  function guardsUp(x, z, r) {
    const GD = CBZ.gunDiscipline, see = function (p, cop) {
      if (!p || p.dead || !p.pos || p.ko > 0 || p.inCar || p._custodyJob || (p._verbS && !p._verbS.done)) return; const d = Math.hypot(p.pos.x - x, p.pos.z - z); if (d > r) return;
      if (GD && GD.trigger && (p.armed || cop)) GD.trigger(p, "shots-near");
      if (!p.staffPost && !p._npcAttached && p.group) nerveOf(p)._cbTurn = { x: x, z: z, t: now() + 0.15 + 0.5 * hash01(p, 0x6A21), until: now() + 5 + 6 * hash01(p, 0x6A22) };
      if (TURN.indexOf(p) < 0) TURN.push(p);
    };
    for (const c of CBZ.cityCops || []) see(c, true);
    for (const p of CBZ.cityPeds || []) if (p && (p.kind === "security" || p.guard || p.milRank || p.staffPost || p._detailBrain || p._protUnit)) see(p, false);
  }
  const TURN = [];
  if (CBZ.onUpdate) CBZ.onUpdate(35.92, function () {
    for (let i = TURN.length - 1; i >= 0; i--) {
      const p = TURN[i], q = nerveOf(p)._cbTurn, t = now();
      if (!q || p.dead || t > q.until || p.ko > 0 || p.curTarget || p.npcTarget || p.rage) { nerveOf(p)._cbTurn = null; TURN.splice(i, 1); continue; }
      if (t < q.t || (p.speed || 0) > 0.4) continue; faceAt(p, q.x, q.z, 0.4);
    }
  });
  // hand to the mouth: at the sight of a dead man, or of a street with a hole in it
  const GASP = [];
  function gasp(p, secs) { const ch = p.char; if (!ch || ch.pose || p.armed || !CBZ.charPoses || !CBZ.charPoses.gasp) return; ch.pose = "gasp"; GASP.push({ p: p, t: secs }); }
  if (CBZ.onUpdate) CBZ.onUpdate(35.93, function (dt) { for (let i = GASP.length - 1; i >= 0; i--) { const G = GASP[i], ch = G.p.char; G.t -= dt; if (G.t > 0 && !G.p.dead && ch && ch.pose === "gasp" && G.p.state !== "flee" && !G.p.rage) continue; if (ch && ch.pose === "gasp") ch.pose = null; GASP.splice(i, 1); } });

  /* WHOSE WAY LEADS THERE. He was not here when it happened. Sixty metres off he sees it: he
     slows, stands and stares, films it perhaps, and takes another way. A dead man on the
     pavement he sees at ten: the hand goes to the mouth, he stops, and goes round. */
  const _dr = { x: 0, z: 0, r: 0, age: 0, kind: "" }, DEAD = []; let deadT = -1e9;
  function theDead(t) {
    if (t - deadT < 1 && t >= deadT) return DEAD; deadT = t; DEAD.length = 0;
    for (const A of [CBZ.cityPeds, CBZ.cityCops]) if (A) for (let i = 0; i < A.length && DEAD.length < 40; i++) { const b = A[i]; if (b && b.dead && b.pos && !b.culled && !b.inCar) DEAD.push(b); }
    return DEAD;
  }
  /* BEHIND SOMETHING. After the bang one in four does not run down the open street: he gets a car, a kiosk, a wall between himself and
     it, goes down on his heels there, looks over once or twice, and leaves when it has been quiet for a while. */
  const _hb = [];
  function hideSpot(p, x, z) {
    if (!CBZ.queryCollidersNear) return null;
    const px = p.pos.x, pz = p.pos.z, d0 = Math.hypot(px - x, pz - z); let best = null, bs = 1e9;
    const see = function (cx, cz, hw, hd, yaw) {
      const ax = cx - x, az = cz - z, l = Math.hypot(ax, az) || 1, ux = ax / l, uz = az / l, s = Math.sin(yaw), c = Math.cos(yaw);
      // how deep the thing is along the line from the bang through its middle
      const u = Math.abs(ux * c - uz * s), v = Math.abs(ux * s + uz * c), deep = Math.min(u > 1e-3 ? hw / u : 1e9, v > 1e-3 ? hd / v : 1e9), q = deep + 0.55, sx = cx + ux * q, sz = cz + uz * q, d = Math.hypot(sx - px, sz - pz);
      if (d > 13 || Math.hypot(sx - x, sz - z) < Math.min(12, d0 * 0.7) || (CBZ.cityInRoad && !yaw && CBZ.cityInRoad({ pos: { x: sx, y: p.pos.y, z: sz } }))) return;
      let taken = 0; for (let i = 0; i < HIDE.length; i++) if (Math.hypot(HIDE[i].x - sx, HIDE[i].z - sz) < 0.9) taken = 1; if (taken) return;
      const sc = d + (Math.hypot(sx - x, sz - z) < d0 - 3 ? 6 : 0); if (sc < bs) { bs = sc; best = { x: sx, z: sz }; }
    };
    const L = CBZ.cityCars || []; for (let i = 0; i < L.length; i++) { const c = L[i]; if (!c || c.dead || !c.pos || Math.abs(c.v || 0) > 0.6 || Math.abs(c.pos.x - px) > 15 || Math.abs(c.pos.z - pz) > 15) continue; see(c.pos.x, c.pos.z, ((c.model && c.model.w) || 1.9) / 2, ((c.model && c.model.l) || 4.4) / 2, c.heading || 0); }
    const B = CBZ.queryCollidersNear(px, pz, 10, _hb) || _hb, y = p.pos.y || 0;
    for (let i = 0; i < B.length; i++) { const c = B[i]; if (!c || c.minX == null || c.door || c.car || c.ent || c._street || (c.y0 != null && c.y0 > y + 0.4) || (c.y1 != null && c.y1 < y + 0.8)) continue; const w = c.maxX - c.minX, d = c.maxZ - c.minZ; if (w > 9 || d > 9 || w < 0.5 && d < 0.5) continue; see((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2, w / 2, d / 2, 0); }
    return best;
  }
  const HIDE = [];
  function hide(p, x, z) {
    if (!p.pos || p.child || p.gang || p.guard || p.staffPost || p.vendor || p.inCar || (p.char && p.char.sitting) || hash01(p, 0x6A40) > 0.27) return false;
    const d = Math.hypot(p.pos.x - x, p.pos.z - z); if (d < 9 || d > 75) return false;
    const s = hideSpot(p, x, z); if (!s) return false;
    p.rage = null; p.path = null; p.finalGoal = null; p.chatT = 0; p.panic = 0; hold(p, "hide", 9 + 12 * hash01(p, 0x6A41));
    HIDE.push({ p: p, x: s.x, z: s.z, bx: x, bz: z, t: 0, there: 0 }); return true;
  }
  if (CBZ.onUpdate) CBZ.onUpdate(33.95, function (dt) {
    for (let i = HIDE.length - 1; i >= 0; i--) {
      const H = HIDE[i], p = H.p, t = now(); H.t += dt;
      if (p.dead || p.ko > 0 || p.rage || p.surrender || p._cbResp !== "hide" || t >= p._cbUntil || p.culled) {
        HIDE.splice(i, 1); if (p._cbResp === "hide") p._cbResp = null; if (!p.dead) { dropOrder(p); p.panic = 0; p.alarmed = Math.min(p.alarmed || 0, 1); drop(p); } continue;
      }
      p.panic = 0;                                                          // (his fear is spent on staying down, not on running out of it)
      const d = Math.hypot(H.x - p.pos.x, H.z - p.pos.z);
      if (!H.there && d > 0.5 && H.t < 6) { p.state = "walk"; p.pause = 0; order(p, H.x, H.z, 3.9, 0.3); p.poseCower = Math.max(p.poseCower || 0, H.t < 0.5 ? 0.2 : 0); continue; }
      if (!H.there) { H.there = H.t; EXEC.stop(p); }
      p.speed = 0; p.state = "idle"; p.pause = Math.max(p.pause || 0, 0.4); faceAt(p, H.bx, H.bz, 0.4);
      const u = (H.t - H.there + hash01(p, 0x6A42) * 2) % 4.6; if (u < 3.5 || H.t - H.there < 2) p.poseCower = Math.max(p.poseCower || 0, 0.25);      // (down; and now and then up, to look)
    }
  });

  function wary(p, t) {
    const q = nerveOf(p); if (t < (q._cbWary || 0)) return false; q._cbWary = t + 0.5 + 0.3 * hash01(p, 0x6A30);
    if (!p.group || p.gang || p.guard || p.staffPost || p.vendor || p.companion || p.recruited || p.inCar || p.controlled || p.medic || p.kind === "security" || p.state === "sit" || p.enterT > 0 || p._aidTo || !CBZ.cityDreadAt) return false;
    const street = p.moveOrder && p.moveOrder._street, tg = p.target;
    if (!street && p.state === "walk" && tg) {
      const dx = tg.x - p.pos.x, dz = tg.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d > 1.5 && !CBZ.cityDreadAt(p.pos.x, p.pos.z, null)) {
        let hit = false; for (let k = 1; k <= 4 && !hit; k++) { const s = Math.min(d, k * 9); hit = CBZ.cityDreadAt(p.pos.x + dx / d * s, p.pos.z + dz / d * s, _dr); }
        if (hit) { if (t < (q._cbShunT || 0)) { drop(p); return false; } q._cbShunT = t + 14; q._cbShun = { x: _dr.x, z: _dr.z, t0: t }; EXEC.stop(p); p.chatT = 0; if (hash01(p, 0x6A31) < 0.35) gasp(p, 2.5); hold(p, "stop", 2.4 + 5 * hash01(p, 0x6A32 + ((t / 30) | 0))); return true; }
      }
    }
    const L = theDead(t); if (!L.length || (p._cbResp && holding(p, t))) return false;
    for (let i = L.length - 1, n = 0; i >= 0 && n < 40; i--, n++) {
      const b = L[i], bp = b && b.dead && !b.animal && !b.culled ? posOf(b) : null; if (!bp || q._cbSaw === b || Math.abs((bp.y || 0) - (p.pos.y || 0)) > 2) continue;
      const d = Math.hypot(bp.x - p.pos.x, bp.z - p.pos.z), yw = p.group.rotation.y; if (d > 10 || d < 0.3 || (d > 4 && (bp.x - p.pos.x) * Math.sin(yw) + (bp.z - p.pos.z) * Math.cos(yw) < d * 0.35)) continue;
      q._cbSaw = b; if (hash01(p, 0x6A33) < 0.12) return false;                       // (there is always one who looks the other way)
      if (!watch(p, bp.x, bp.z, null, b)) return false;
      const F = q._cbRing; if (F) { F.down = true; F.over = false; if (!(F.t0 < t - 1)) F.t0 = t; }
      q._cbRad = 2.6 + 2.6 * hash01(p, 0x6A34); q._cbStay = 5 + 8 * hash01(p, 0x6A35); q._cbLook = t; q._cbDuck = 0; q._cbFroze = 0.9 + hash01(p, 0x6A36); q._cbStill = t + q._cbFroze; q._cbHelp = 0; q._cbMine = t;
      p._cbUntil = t + q._cbStay; if (hash01(p, 0x6A37) < 0.55) { q._cbFilm = false; gasp(p, 3 + 2 * hash01(p, 0x6A38)); }
      return tickWatch(p, t);
    }
    return false;
  }
  // the errand is off: another one (peds.js pickRoutineGoal takes none that lies there)
  function drop(p) { p.path = null; p.finalGoal = null; if (p.target && p.target.set) p.target.set(p.pos.x, 0, p.pos.z); p.state = "walk"; p.pause = 0; }
  // where he LIES: thrown, his root is where his soles would be, a leg's length from his chest
  function lyingAt(v, out) {
    const c = v && v.char, e = c && c.neck && c.neck.matrixWorld && (v._ragActive || v.dead) ? c.neck.matrixWorld.elements : null, h = e && c.parts && c.parts.ll ? c.parts.ll.matrixWorld.elements : null, p = posOf(v);
    if (h && p && Math.abs(e[12] - p.x) + Math.abs(e[14] - p.z) < 5) { out.x = e[12] * 0.6 + h[12] * 0.4; out.z = e[14] * 0.6 + h[14] * 0.4; } else if (p) { out.x = p.x; out.z = p.z; }
    return out;
  }
  // the one on his knee and the one with the phone, every frame, until they are done or something else has them
  function tickAid(dt) {
    for (let i = AID.length - 1; i >= 0; i--) {
      const A = AID[i], p = A.p, q = nerveOf(p); A.t += dt;
      const mine = !p.dead && p._cbResp === "watch" && q._cbRing === A.F && !(p.ko > 0) && !p.rage, up = A.v && !A.v.dead && !(A.v.ko > 0) && !A.v._ragActive && !(A.v._bf && A.v._bf.on) && !(A.v._phys && A.v._phys.down > 0);
      const done = !mine || up || A.t > 40 || (A.at && A.t - A.at > (q._cbHelp === 1 ? 13 : 9));
      if (q._cbHelp === 1 && !done) { if (A.at && p.char && p.char.kneelB > 0.9 && !p.char.pose) p.char.pose = "tend"; else if (!A.at && q._cbKnee) { A.at = A.t; try { CBZ.moves.kneel(p, { look: { x: A.F.x, z: A.F.z } }); } catch (e) { /* he stands by him */ } } }
      if (q._cbHelp === 2 && !done && !A.at && A.t > q._cbFroze + 1.4 && p.state === "idle") { A.at = A.t; p._onCall = true; }
      if (!done) continue;
      AID.splice(i, 1); p._onCall = q._cbHelp === 2 ? false : p._onCall;
      if (q._cbHelp === 1 && q._cbKnee) { if (p.char && p.char.pose === "tend") p.char.pose = null; if (!p.dead && CBZ.moves && CBZ.moves.kneel) { try { CBZ.moves.kneel(p, false); } catch (e) { /* he is up */ } } }
      q._cbHelp = 0; q._cbKnee = false; q._cbStill = now() + 1.4;
    }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(35.91, function (dt) { if (AID.length) tickAid(dt); });
  // where it is now: between the two of them, as long as they are at each other
  function ringPlace(F, t) {
    if (F.at === t) return; F.at = t;
    if (F.down) { lyingAt(F.victim, F); return; }
    const a = posOf(F.by), b = posOf(F.victim), up = a && !F.by.dead;
    if (up && b && Math.hypot(a.x - b.x, a.z - b.z) < 4.5) { F.x = (a.x + b.x) / 2; F.z = (a.z + b.z) / 2; }
    else if (b) { F.x = b.x; F.z = b.z; }                 // (one of them has walked off: they look at who is lying there)
  }
  function watch(p, x, z, by, victim) {
    if (!p || !p.pos || p.dead || p.kind === "cop" || p.kind === "security" || p.guard || p.staffPost || p.vendor || p.companion || p.recruited || p.inCar ||
        p.reportState || p.child || p.state === "sit" || (p.char && p.char.sitting) || !adopt(p)) return false;
    if (CBZ.mob?.roadResponse?.(p)) return false;
    const F = ringOf(x, z, by, victim), t = now();
    if (p._cbResp === "watch" && nerveOf(p)._cbRing === F) { p._cbUntil = Math.max(p._cbUntil, t + nerveOf(p)._cbStay); return true; }
    const d0 = Math.hypot(p.pos.x - x, p.pos.z - z);
    if ((F.n >= RING_MAX && d0 > 7) || F.n >= RING_MAX * 2 || (holding(p, t) && (PRI[p._cbResp] || 0) > PRI.watch)) return false;
    const pr = (p._brain && p._brain.personality) || {}, nerve = pr.courage == null ? 0.4 : pr.courage;
    if (nerveOf(p)._cbRing) nerveOf(p)._cbRing.n = Math.max(0, nerveOf(p)._cbRing.n - 1);
    F.n++; nerveOf(p)._cbRing = F; nerveOf(p)._cbGo = false; nerveOf(p)._cbStill = 0;
    nerveOf(p)._cbRad = 2.8 + (1 - nerve) * 2.6 + hash01(p, 0x4216) * 1.2;
    nerveOf(p)._cbFilm = !p.armed && (pr.curiosity == null ? 0.5 : pr.curiosity) > 0.45 && hash01(p, 0x4217) < 0.2;
    nerveOf(p)._cbStay = 3.5 + hash01(p, 0x4218) * 5.5;            // how long he lingers after the last blow
    nerveOf(p)._cbLook = t + reactDelay(p, d0, true);     // (nobody stops on the same frame)
    hold(p, "watch", nerveOf(p)._cbStay);
    return true;
  }
  function endWatch(p) {
    nerveOf(p)._cbMine = 0;
    if (nerveOf(p)._cbRing) { nerveOf(p)._cbRing.n = Math.max(0, nerveOf(p)._cbRing.n - 1); nerveOf(p)._cbRing = null; }
    if (p._cbResp === "watch") p._cbResp = null;
    dropOrder(p);
    if (p.state === "film" || p.state === "idle") { p.state = "walk"; p.pause = 0; }
  }
  function tickWatch(p, t) {
    const F = nerveOf(p)._cbRing, by = F && F.by;
    // a gun in it is not a fist fight any more: whatever the guns' own rules say
    if (!F || F.over || (by && armedOf(by) && !by.dead) || (!F.down && (p.fear || 0) > 8.5)) { endWatch(p); return false; }
    if (t < nerveOf(p)._cbLook) return false;                       // (it has not reached him yet: he walks on)
    ringPlace(F, t);
    const q = nerveOf(p);
    if (F.down) {
      if (q._cbDuck > 0) { p.poseCower = Math.max(p.poseCower || 0, q._cbDuck); q._cbDuck = 0; q._cbStill = t + (Math.hypot(p.pos.x - F.x, p.pos.z - F.z) < 2.6 ? 0.22 : q._cbFroze); EXEC.stop(p); }
      else if (q._cbFroze && !(q._cbStill >= q._cbLook)) q._cbStill = Math.max(q._cbStill, q._cbLook + q._cbFroze);
      if (q._cbHelp === 1 && t > q._cbLook + q._cbFroze + 0.6) {
        const dx = p.pos.x - F.x, dz = p.pos.z - F.z, d = Math.hypot(dx, dz) || 0.01;
        if (q._cbKnee || d < 0.95) { if (!q._cbKnee) { EXEC.stop(p); q._cbKnee = true; } p.speed = 0; p.state = "idle"; p.pause = Math.max(p.pause || 0, 0.6); return true; }
        p.state = "walk"; p.pause = 0; p.path = null; p.finalGoal = null; order(p, F.x + dx / d * 0.72, F.z + dz / d * 0.72, (p.baseSpeed || 1.5) * 1.5, 0.12);
        return true;
      }
    }
    if (p.chatT > 0) p.chatT = 0;                          // (whoever was talking stops talking: peds.js keeps a talker where he is)
    const dx = p.pos.x - F.x, dz = p.pos.z - F.z, d = Math.hypot(dx, dz) || 0.01, want = nerveOf(p)._cbRad, off = d - want;
    if (!nerveOf(p)._cbGo && (off > 1.2 || off < -0.7) && t > nerveOf(p)._cbStill) { nerveOf(p)._cbGo = true; nerveOf(p)._cbGoT = t; }
    else if (nerveOf(p)._cbGo && (Math.abs(off) < 0.35 || t - nerveOf(p)._cbGoT > 5)) { nerveOf(p)._cbGo = false; nerveOf(p)._cbStill = t + 1.2; }      // (five seconds and not there: something is in the way, he looks from here)
    if (nerveOf(p)._cbGo) {
      const base = p.baseSpeed || 1.5, x = F.x + dx / d * want, z = F.z + dz / d * want;
      p.state = "walk"; p.pause = 0; p.path = null; p.finalGoal = null;
      const o = order(p, x, z, off < -1.6 ? base * 1.5 : off < 0 ? base * 0.8 : base * 1.15, 0.25);
      o.face = off < 0 ? Math.atan2(-dx, -dz) : null; o.strafe = off < 0;                // back a step without taking his eyes off it
      return true;
    }
    if (p.moveOrder || p.state === "walk" || p.state === "wander") EXEC.stop(p);
    p.speed = 0; p.state = nerveOf(p)._cbFilm && t - F.t < 7 ? "film" : "idle";
    EXEC.face(p, F.x, F.z);
    return true;
  }

  // ============================================================
  //  PER-THINK CONSUMER (peds.js think() calls this near the top).
  //  Returns true when the brain owns this tick.
  // ============================================================
  const _wth = { x: 0, z: 0, src: null, armed: false };
  function think(p, dt, ctx) {
    const b = BR();
    if (!b || p.dead || p._stormer) return false;
    if (!adopt(p)) return false;
    if (p._brain && p._brain.leave && leaving(p, b, dt)) return true;
    const t = now();
    const cuffs = playerCuffed();
    if (cuffs) {
      // how long the street has had to get used to him (a new run, or cuffs
      // off for a while, and he is news again)
      if (CUF.onT < 0 || t < CUF.onT || t - CUF.seenT > 5) CUF.onT = t;
      if (t < CUF.lineT) CUF.lineT = -1e9;
      CUF.seenT = t;
    }
    if (cuffs && p.rage && isPlayerActor(p.rage) && p.kind !== "cop") { p.rage = null; if (p.state === "fight" || p.state === "confront") p.state = "walk"; }
    // a fight or a levelled gun OUTRANKS every held street reaction: a gawker
    // who gets punched swings back, a runner covered at gunpoint freezes
    if ((p.rage && !p.rage.dead) || p.surrender || (p.surrenderT || 0) > 0) {
      if (p._cbResp && p._cbResp !== "fight" && p._cbResp !== "intervene" && p._cbResp !== "fight-confront") { p._cbResp = null; p._cbAfter = null; }
      if (p.reportState) cancelWitness(p, "interrupted");
      return false;
    }
    // 1) an in-progress visible report. The player can STOP it: close in with
    //    a gun out and a timid caller drops the phone and runs.
    if (p.reportState) {
      if (p.reportState === "phone" && ctx && ctx.playerArmed && ctx.dpl < 6 && hash01(p, 0x5CA2 + ((t * 2) | 0)) < 0.5) {
        cancelWitness(p, "scared");
        p.fear = 10; p.alarmed = Math.max(p.alarmed || 0, 5);
        p._cbResp = null;
        const P = CBZ.player;
        return perform(p, "flee", setTh(_wth, P.pos.x, P.pos.z, PA(), true));
      }
      if (tickReport(p)) return true;
    }
    // 2) a bang this body HEARD: react once its own delay has run
    const h = b.memory.heard(p);
    const w0 = witnessOf(p);
    // the same event seen AND heard is one event: the witness record (who did
    // it, and this person's own flee/film/report/cower choice) is the richer
    // answer, so the bang only startles someone who didn't witness it
    const sameEvent = !!(h && w0 && w0.t != null && Math.abs(w0.t - h.t) < 1.5 && Math.abs(w0.x - h.x) + Math.abs(w0.z - h.z) < 12);
    if (h && sameEvent) nerveOf(p)._cbHeardT = h.t;
    if (h && h.t !== nerveOf(p)._cbHeardT && (h.kind === "gunshot" || h.kind === "explosion" || h.kind === "scream")) {
      nerveOf(p)._cbHeardT = h.t;
      nerveOf(p)._cbBangAt = h.t + (h.kind === "explosion" && h.d < 10 ? 0.05 + hash01(p, 0xB1A5) * 0.15 : reactDelay(p, h.d || 0, true));
      nerveOf(p)._cbBang = h;
    }
    if (nerveOf(p)._cbBang && t >= nerveOf(p)._cbBangAt) {
      const hb = nerveOf(p)._cbBang; nerveOf(p)._cbBang = null;
      // the flinch belongs to the moment THIS body registers it
      p.poseCower = Math.max(p.poseCower || 0, 0.5 + 0.8 * clamp01(1 - (hb.d || 0) / 30));
      if (hb.kind === "explosion" && hide(p, hb.x, hb.z)) return true;
      if (hb.kind === "explosion" && (hb.d || 0) < 12) {
        p.rage = null; p._cbResp = null; p.fear = 10;                 // BLAST SEAT
        return perform(p, "flee", setTh(_wth, hb.x, hb.z, hb.source, true));
      }
      if (!p.rage && p.state !== "fight" && !p.companion && !p.guard) {
        const r = respond(p, hb.source, hb.x, hb.z, hb.kind !== "scream", false, hb.kind);
        if (r && r !== "ignore") return perform(p, r, setTh(_wth, hb.x, hb.z, hb.source, hb.kind !== "scream"));
      }
    }
    // 3) a witness record → its response, after the reaction delay
    const w = witnessOf(p);
    if (w && w.t != null && t - w.t < 25 && !w.cancelled) {
      if (nerveOf(p)._cbW !== w || nerveOf(p)._cbWT !== w.t) {
        nerveOf(p)._cbW = w; nerveOf(p)._cbWT = w.t; nerveOf(p)._cbWDone = false;
        nerveOf(p)._cbWAt = w.t + reactDelay(p, Math.hypot(p.pos.x - w.x, p.pos.z - w.z), false);
        if (w.perp) p.mem = w.perp;
      }
      const perp = w.perp && w.perp.pos ? w.perp : null;
      const px = perp ? perp.pos.x : w.x, pz = perp ? perp.pos.z : w.z;
      if (!nerveOf(p)._cbWDone && t >= nerveOf(p)._cbWAt) {
        nerveOf(p)._cbWDone = true;
        const armed = perp ? armedOf(perp) : false;
        const resp = w.response;
        // nobody dials 911 point-blank: a close caller puts distance in first
        if (resp === "report" && Math.hypot(p.pos.x - px, p.pos.z - pz) < 9) {
          perform(p, "flee", setTh(_wth, px, pz, perp, armed));
          p._cbAfter = "report";
          return true;
        }
        if (resp && resp !== "ignore" && perform(p, resp, setTh(_wth, px, pz, perp, armed))) return true;
      }
      // a runner / gawker who is ALSO going to call it in pulls the phone out
      // once they're clear, a beat before the brain lands the call
      if (nerveOf(p)._cbWDone && callLive(w) && !p.reportState && t >= w.reportAt - 3.4 && p._cbResp !== "cower") {
        if (Math.hypot(p.pos.x - px, p.pos.z - pz) > (p._cbResp === "watch" ? 3.5 : 12) && !(p._cbResp === "flee" && holding(p, t))) { beginReport(p); return true; }      // (from the ring too: he is one of many)
        w.reportAt = Math.max(w.reportAt, t + 1.5);           // still running for it — the call waits
      }
    }
    // 4) a held reaction plays out; then its follow-up (cower → flee, flee → call)
    if (p._cbResp === "watch") {
      const F = nerveOf(p)._cbRing; if (F) p._cbUntil = Math.max(p._cbUntil, (F.down ? nerveOf(p)._cbMine || F.t0 : F.t) + nerveOf(p)._cbStay);       // (as long as there are blows, and a while)
      if (holding(p, t)) return tickWatch(p, t);
      endWatch(p); return false;
    }
    if (holding(p, t)) {
      if (p._cbResp === "film") {
        const ww = witnessOf(p), perp = ww && ww.perp && ww.perp.pos && !ww.perp.dead ? ww.perp : null;
        if (perp) {
          if (Math.hypot(perp.pos.x - p.pos.x, perp.pos.z - p.pos.z) < 7) return perform(p, "flee", setTh(_wth, perp.pos.x, perp.pos.z, perp, true));
          p.speed = 0; p.state = "film"; EXEC.face(p, perp.pos.x, perp.pos.z);
        }
        return true;
      }
      if (p._cbResp === "hide") return true;
      if (p._cbResp === "stop") { const S = nerveOf(p)._cbShun; p.speed = 0; if (S) { EXEC.face(p, S.x, S.z); p.state = hash01(p, 0x6A39) < 0.4 && t - S.t0 > 1.2 ? "film" : "idle"; } return true; }
      if (p._cbResp === "cower" || p._cbResp === "cover") { p.speed = 0; return true; }
      if (p._cbResp === "stare") {
        const P = CBZ.player;
        if (!cuffs || !P || !P.pos) { p._cbResp = null; return false; }
        if (t < (p._cbStareBackT || 0)) order(p, p._cbStareBX, p._cbStareBZ, (p.baseSpeed || 1.5) * 0.8, 0.25);
        else { dropOrder(p); p.speed = 0; }
        EXEC.face(p, P.pos.x, P.pos.z);
        return true;
      }
      if (p._cbResp === "flee") { if (p.state !== "flee") p.state = "flee"; return true; }
      return false;                                          // fight / confront / intervene: think's rage path carries it
    }
    if (p._cbResp) {
      const after = p._cbAfter, prev = p._cbResp;
      p._cbAfter = null; p._cbResp = null;
      if (prev === "stop") { drop(p); return false; }
      if (after === "flee" && (prev === "cower" || prev === "cover")) return perform(p, "flee", setTh(_wth, nerveOf(p)._cbAfterX, nerveOf(p)._cbAfterZ, null, true));
      if (after === "report" && callLive(witnessOf(p)) && !p.reportState) { beginReport(p); hold(p, "report", 1); return true; }
    }
    // 5) nothing else on: a cuffed man going by is worth a look
    if (cuffs && cuffedStare(p, t)) return true;
    // 6) nor does he walk into where a bomb fell, or past a dead man as if he were a bin
    if (wary(p, t)) return true;
    return false;
  }

  // ============================================================
  //  DISMISS — letting go of a man who worked for you. ONE path for every
  //  way a city body stops working for somebody: your crewman let go (the
  //  wheel's Dismiss, city/orders.js), a crewman who walks off unpaid
  //  (careers.js), a compound hand who quits (compoundcrew.js), the
  //  President's General / Director / Commissioner / Chief / press secretary
  //  (president_staff.js). It used to be a few field writes at each site:
  //  the title over his head was baked into his name ("General Brandt") and
  //  his job flags stayed set, so the tag kept his old post; the brain kept
  //  the job's held fight/flight and his crew side was wiped, so the guns of
  //  the people he had stood beside for an hour became a threat (he crouched
  //  into cover and drew on them); a stale guard leash / follow slot / pin
  //  pulled him round in a circle. Now: every job field is cleared here, the
  //  brain's dismiss (systems/brain.js) ends his post and walks him off, and
  //  the walk is the street's own routine walk (path + pedNav) to his home.
  //    opts: from (who let him go; default the player), familiar (more brain
  //          factions whose guns he knows, e.g. the President's "detail"),
  //          line (his one line;
  //          null when the caller speaks it), to {x,z} (default his home),
  //          path [{x,z}] (an exit route before `to`, e.g. the office aisle),
  //          nod (s he stands and faces you first), name (his plain name),
  //          job (his trade now; default none: the caster deals him one)
  // ============================================================
  function homeOf(p, from) {
    const h = p._home || p._digs;
    if (h) {
      const d = h.building && h.building.door;
      if (d && isFinite(d.x)) return { x: d.x, z: d.z };
      if (isFinite(h.cx)) return { x: h.cx, z: h.cz };
    }
    const A = CBZ.cityPedArena ? CBZ.cityPedArena() : (CBZ.city && CBZ.city.arena);
    const fp = posOf(from) || p.pos;
    if (A && typeof A.randomSidewalkPoint === "function") {
      // a street a block or two off, AWAY from the man he just left
      let best = null, bs = -1e9;
      for (let i = 0; i < 6; i++) {
        let q = null; try { q = A.randomSidewalkPoint(p.pos); } catch (e) { q = null; }
        if (!q) continue;
        const d = Math.hypot(q.x - p.pos.x, q.z - p.pos.z);
        if (d < 25) continue;
        const sc = -Math.abs(d - 60) + Math.hypot(q.x - fp.x, q.z - fp.z) * 0.5;
        if (sc > bs) { bs = sc; best = { x: q.x, z: q.z }; }
      }
      if (best) return best;
    }
    let dx = p.pos.x - fp.x, dz = p.pos.z - fp.z;
    const L = Math.hypot(dx, dz) || 1;
    if (L < 0.01) { dx = 0; dz = 1; }
    return { x: p.pos.x + dx / L * 40, z: p.pos.z + dz / L * 40 };
  }
  function dismiss(p, o) {
    const b = BR();
    if (!p || p.dead) return false;
    o = o || {};
    const from = o.from || PA() || CBZ.player || null;
    const job = b && b.job ? b.job(p) : null;
    const side = (job && job.side) || (isCrew(p) ? "player" : (p._brain && p._brain.faction) || null);
    // ---- his orders, the follower engine, the detail's formation
    const O = CBZ.cityOrders2;
    if (p._order && O && O.clear) { try { O.clear(p); } catch (e) {} }
    p._order = null; p._orderWas = null;
    if ((p._cbzSeat || p.inCar) && CBZ.followerOrder) { try { CBZ.followerOrder(p, "alight"); } catch (e) {} }
    p._cbzJob = null; p._sicOn = null; p._boardRun = false; p._cbzWait = null; p._cbzBag = null;
    if (CBZ.protection && CBZ.protection.release) { try { CBZ.protection.release(p); } catch (e) {} }
    p.moveOrder = null;
    // ---- out of your gang / crew
    const pg = g.playerGang;
    let inGang = false;
    if (pg && pg.members) { const i = pg.members.indexOf(p); if (i >= 0) { inGang = true; pg.members.splice(i, 1); } }
    if (p.recruited && p.kind === "crew" && !inGang) g.cityCrew = Math.max(0, (g.cityCrew || 0) - 1);
    if (pg && p.gang === pg.id) p.gang = null;
    if (p.gang === "player") p.gang = null;
    if (p.faction === "player") p.faction = null;
    p.companion = false; p.recruited = false; p.rank = p.gang ? p.rank : null;
    if (p.kind === "crew" || p.kind === "worker") p.kind = "civilian";
    p.tagColor = null; p.npcWanted = 0;
    if (p._hireAggr != null) { p.aggr = p._hireAggr; p._hireAggr = null; }
    // ---- his post: leash, pin, the office's hold on him, the per-person verbs
    p.guard = null; p.homeGuard = null; p.raidT = 0; p.raidLot = null; p.raidGang = null;
    p.staffPost = null; p.controlled = false;
    p._iOnly = false; p._stateStaff = false; p._presStaff = null; p._presOfficer = null;
    if (p.organization === "state") p.organization = null;
    p._iopts = null;
    if (o.name) p.name = o.name;
    if (o.job !== undefined) p.job = o.job;
    if (inGang) {
      if (CBZ.cityPlayerGangSync) { try { CBZ.cityPlayerGangSync(); } catch (e) {} }
      if (CBZ.cityPlayerGangApply) { try { CBZ.cityPlayerGangApply(); } catch (e) {} }   // recounts g.cityCrew off the members left
    }
    if (CBZ.interactions && CBZ.interactions.refresh) { try { CBZ.interactions.refresh(); } catch (e) {} }
    // ---- on his feet, hands down, no held street reaction
    const M = CBZ.moves;
    if (M && M.posture) {
      let ps = "stand"; try { ps = M.posture(p); } catch (e) { ps = "stand"; }
      if (ps === "crouch" && M.crouch) M.crouch(p, false);
      else if (ps !== "stand" && ps !== "transition" && M.stand) { try { M.stand(p); } catch (e) {} }
    }
    if (p.char) { p.char.sitting = false; p.char.handsUp = false; p.char.surrender = false; p.char.typing = false; }
    if (p._deskAnchor && CBZ.cityReleaseDesk) { try { CBZ.cityReleaseDesk(p); } catch (e) {} }
    p.poseCower = 0; p.poseHandsUp = false; p.poseAimBack = false; p._twPose = false;
    p.surrender = false; p.surrenderT = 0;
    p.rage = null; p.mem = null; p.alarmed = 0; p.fear = 0; p.hunt = 0;
    p._cbResp = null; p._cbAfter = null; p._cbUntil = 0; p._reactHold = 0;
    p._cbThreatSrc = null; nerveOf(p)._cbBang = null; nerveOf(p)._cbConfrontT = -1e9;
    p._faceT = 0; p._faceAt = null; p.chatT = 0; p.approach = null;
    p.path = null; p.finalGoal = null; p.pause = 0; p.state = "idle";
    if (p._iqPos) { p._iqPos = null; p._iqPlant = false; }
    if (p.target && p.target.set && p.pos) p.target.set(p.pos.x, 0, p.pos.z);
    // ---- the brain: a street body again (pedestrian, civilians), let go
    release(p);
    if (!adopt(p) || !b || !b.dismiss) {
      // no brain: the plain routine walk home
      const to0 = o.to || homeOf(p, from);
      p.path = (o.path || []).concat([to0]); p.finalGoal = { x: to0.x, z: to0.z };
      if (p.target && p.target.set) p.target.set(p.path[0].x, 0, p.path[0].z);
      p.state = "walk";
      if (o.line) say(p, o.line, 2.4);
      return true;
    }
    const to = o.to || homeOf(p, from);
    b.dismiss(p, { from: from, fromFaction: side, familiar: o.familiar || null, to: to, line: o.line || null, nod: o.nod != null ? o.nod : 1.1, arrive: o.arrive });
    nerveOf(p)._leavePath = o.path && o.path.length ? o.path.slice() : null;
    nerveOf(p)._leaveRouted = false;
    return true;
  }
  // the brain's LEAVE intent on a city body: the nod is a stop and a held face
  // at the man he worked for; the walk is the street's routine walk (path +
  // finalGoal, which city/pednav.js routes round the block), set once
  const _lctx = { threat: null };
  function leaving(p, b, dt) {
    // a hit, a gun turned on him, a cuff: the street's answers outrank the walk
    if ((p.rage && !p.rage.dead) || p.surrender || (p.surrenderT || 0) > 0 || p.restraint || p.alarmed > 0 ||
        (CBZ.cityPanicAt && CBZ.cityPanicAt(p.pos.x, p.pos.z) > 0.9)) { p._brain.leave = null; return false; }
    const I = b.tick(p, dt || 0, _lctx);
    if (!I || I.kind !== "leave") { nerveOf(p)._leavePath = null; return false; }
    if (I.say) say(p, I.say, 2.4);
    if (I.phase === "nod") {
      dropOrder(p);
      p.speed = 0; p.path = null; p.finalGoal = null; p.state = "idle"; p.pause = Math.max(p.pause || 0, 0.2);
      if (p.target && p.target.set) p.target.set(p.pos.x, 0, p.pos.z);
      const tp = I.target && posOf(I.target);
      if (tp) EXEC.face(p, tp.x, tp.z);
      return true;
    }
    if (!nerveOf(p)._leaveRouted || !p.finalGoal) {
      nerveOf(p)._leaveRouted = true;
      dropOrder(p);
      const goal = { x: I.x, z: I.z };
      p.path = (nerveOf(p)._leavePath || []).concat([goal]); nerveOf(p)._leavePath = null;
      p.finalGoal = goal;
      if (p.target && p.target.set) p.target.set(p.path[0].x, 0, p.path[0].z);
      p._goalKind = "home"; p._homeAt = { x: goal.x, z: goal.z };
    }
    if (p.state !== "walk") p.state = "walk";
    return true;
  }

  // ============================================================
  //  RETALIATION — proportional. A hit on one of a body of people (a set, a
  //  unit, a friend clique) asks the brain who joins and HOW HARD.
  // ============================================================
  function holster(p) {
    if (!p || !p.armed || p._holster) return;
    p._holster = { weapon: p.weapon, ammo: p.ammo };
    p.armed = false; p.weapon = null;
    if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(p);
  }
  function unholster(p) {
    const h = p && p._holster; if (!h) return;
    p._holster = null;
    if (p.dead) return;
    p.armed = true; p.weapon = h.weapon; p.ammo = h.ammo;
    if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(p);
  }
  function harmOf(victim, aggressor) {
    let h = armedOf(aggressor) ? 0.55 : 0.28;
    if (victim.hp != null && victim.maxHp) h += (1 - victim.hp / victim.maxHp) * 0.3;
    if (victim.dead) h = 1;
    if (victim.gang && CBZ.cityAtWar) {
      const pg = g.playerGang;
      const ag = aggressor && (aggressor.gang || (isPlayerActor(aggressor) && pg && pg.founded ? pg.id : null));
      if (ag && CBZ.cityAtWar(victim.gang, ag)) h += 0.25;
    }
    return clamp01(h);
  }
  function retaliate(victim, aggressor, harm) {
    const b = BR();
    if (!b || !b.social || !b.social.retaliate || !victim || !aggressor || aggressor.dead) return null;
    if (!adopt(victim)) return null;
    // the whole set on the block should be registered before we ask who's near
    const peds = CBZ.cityPeds || [], side = groupOf(victim);
    for (let i = 0; i < peds.length; i++) {
      const o = peds[i];
      if (!o || o === victim || o.dead || !o.pos) continue;
      const dx = o.pos.x - victim.pos.x, dz = o.pos.z - victim.pos.z;
      if (dx * dx + dz * dz < 20 * 20 && groupOf(o) === side) adopt(o);
    }
    if (harm == null) harm = harmOf(victim, aggressor);
    let list = null;
    // the gun's state rides along: against a gunman the core lets only a gun
    // answer, a blade only in its window; everyone else AVOIDS
    const ro = fillShooter(_retOpts, aggressor);
    try { list = b.social.retaliate(victim, aggressor, harm, ro.weapon ? ro : null); } catch (e) { return null; }
    if (!list) return null;
    const ap = posOf(aggressor);
    let barked = false;
    for (let i = 0; i < list.length; i++) {
      const it = list[i], m = it && it.actor, lvl = it && it.level;
      if (!m || m === victim || m.dead || m.controlled || m.companion || m.surrender || m.restraint || m.vendor || (m.ko || 0) > 0) continue;
      if (m.rage && !m.rage.dead && m.rage !== aggressor) continue;    // already in somebody else's fight
      if (CBZ.ownHouse && CBZ.ownHouse(m, aggressor) === "house") continue;
      m.alarmed = Math.max(m.alarmed || 0, 4);
      if (lvl === "avoid") {
        // he would have come; at a gun he does not. Out of its line, and the
        // grudge (booked by the core) keeps for another day.
        if (ap) perform(m, "flee", setTh(_pth, ap.x, ap.z, aggressor, true));
        continue;
      }
      if (lvl === "glare") {
        if (!m.rage && ap) {
          EXEC.face(m, ap.x, ap.z); m.pause = Math.max(m.pause || 0, 1.5); m.state = "idle"; m.speed = 0;
          if (!barked) { barked = true; vsay(m, "glare", null); }
        }
      } else if (lvl === "shove") {
        if (!m.rage) {
          const d = ap ? Math.hypot(ap.x - m.pos.x, ap.z - m.pos.z) : 99;
          let done = false;
          if (d < 2.2 && b.act && b.act.verb) { try { done = !!b.act.verb("shove", m, aggressor, {}); } catch (e) { done = false; } }
          if (!done) EXEC.verb("shove", m, aggressor, {});
        }
      } else if (lvl === "fight") {
        holster(m);                                       // a slap never gets a gun: fists
        m.rage = aggressor; m.state = "fight";
        if (m.target && m.target.set && ap) m.target.set(ap.x, 0, ap.z);
      } else {                                             // "weapon"
        unholster(m);
        m.rage = aggressor; m.state = "fight";
        if (m.target && m.target.set && ap) m.target.set(ap.x, 0, ap.z);
      }
    }
    return list;
  }
  /* THE RAGE GATE (peds.js's rage branch calls this every think). A body set
     on someone — by a retaliation, a mob, a gang call, a shove, a stick-up —
     who has NO GUN of his own does not walk at a GUN: CBZ.brain.threat
     decides. A blade may come inside its window; everyone else runs, gets
     down or puts his hands up, and keeps the grudge. A man with a gun (a
     holstered one too) is left to combat_iq, which fights from cover.
     true = the brain took this think (the rage is dropped). */
  const _gth = { source: null, x: 0, z: 0, armed: true, aimingAtMe: false, distance: 0, kind: "armed", authority: false,
    weapon: "gun", reloading: false, yaw: null };
  function gunGate(p) {
    if (p && p._stormer) return false;
    const r = p && p.rage;
    if (!r || r.dead || p.dead) return false;
    const b = BR();
    if (!b || !b.threat || !b.threat.capability || !adopt(p)) return false;
    if (b.threat.capability(r) !== "gun") return false;
    if (b.threat.capability(p) === "gun") return false;
    const rp = posOf(r);
    if (!rp) return false;
    _gth.source = r; _gth.x = rp.x; _gth.z = rp.z;
    _gth.distance = Math.hypot(p.pos.x - rp.x, p.pos.z - rp.z);
    fillShooter(_gth, r);
    _gth.weapon = "gun";
    _gth.aimingAtMe = !!p._covered;
    let resp = null;
    try { resp = b.threat.respond(p, _gth); } catch (e) { resp = null; }
    if (!resp || resp === "fight") return false;
    p.rage = null;
    if (p.state === "fight" || p.state === "confront") p.state = "idle";
    try { b.memory.grudge(p, r, 0.25); } catch (e) {}
    perform(p, resp === "ignore" ? "flee" : resp, setTh(_pth, rp.x, rp.z, r, true));
    return true;
  }
  const _retOpts = { weapon: null, reloading: false, yaw: null };

  // the man told "fists" draws the moment it stops being a fist fight
  // (fists vs gun only: whether a drawn gun SHOWS, and a stand-down order, is
  // systems/actorweapons.js CBZ.gunDiscipline's one rule)
  function tickHolster(p) {
    const r = p.rage;
    if (!r || r.dead || p.dead) { unholster(p); return; }
    if (ordinary(p)) { if (drawsFor(p, r)) unholster(p); return; }
    if (armedOf(r) || (p.hp != null && p.maxHp && p.hp < p.maxHp * 0.5)) unholster(p);
  }

  /* A QUARREL AT NOON IS NO GUNFIGHT. One resident in seven owns a pistol (peds.js
     makePed), a bump on the pavement leaves a grudge (humancontact.js), a grudge
     becomes an errand (aigoals.js goFeud), and whoever was angry and had a pistol
     shot: residents killed each other in the street by day, over nothing. The
     pistol stays on the belt now unless there is a reason for it:
       fear    the other one has a gun in his hand and it is him he wants, or he is
               being beaten to death (and then one in three)
       blood   that man killed somebody of his (aigoals.js cityNpcFriendDeath)
     Money is the robbers' (`_npcJob`, a demand: they are not asked here), and a
     gang, a guard, the state, a crew, a crowd, a spree have their own rules.
     Asked at the trigger (peds.js npcAttack), so whoever makes somebody angry,
     for whatever reason, does not have to know it. */
  function ordinary(p) {
    return !!(p && !p.isPlayer && (p.kind == null || p.kind === "civilian") && !p.gang && !p.faction && !p.organization && !p.companion && !p.recruited && !p.vendor && !p.guard && !p.homeGuard && !p.staffPost && !p._post &&
      !p.rampage && !p._npcJob && !p._order && !p._scene && !p._sceneRole && !p._nightJob && !p._motelCaller && !p._killer && !p._campaignTarget && !p._hitMark && !p._iOnly && !p.vip && !p._vip && !p._coup && !p._presStorm && !p._stormer && !p._mob && !p._turned && !p._ladder && !(p.bounty > 0) && !p.isBoss);
  }
  function drawsFor(p, r) {
    if (!r || r.dead) return "";
    const hp = p.hp != null && p.maxHp ? p.hp / p.maxHp : 1;
    if (bloodFor(p, r)) return "blood";
    if (CBZ.cityHitLately(p)) return "fear";
    if (isPlayerActor(r)) return playerArmed() || hp < 0.5 || (g.wanted | 0) >= 3 ? "fear" : "";
    if (r.armed && (r.rage === p || r.rampage)) return "fear";
    return hp < 0.3 && hash01(p, 0xFEA7) < 0.34 ? "fear" : "";
  }
  // (you are more than one object: the body others hit, and the actor the city knows)
  function bloodFor(p, r) { const b = p._bloodFor; return !!b && (b === r || isPlayerActor(b) && isPlayerActor(r)); }
  // true: this one has it out with his fists, and the gun is on his belt
  function fistsOnly(p, r) {
    if (!p.armed || !ordinary(p)) return false;
    const why = drawsFor(p, r);
    if (why) { if (!isPlayerActor(r) && p._drewFor !== r) { p._drewFor = r; news(p, r, why); } return false; }
    holster(p);
    // somebody who shoots at others: he does not walk up to that with his fists
    if (r.armed && !isPlayerActor(r)) { const q = posOf(r); p.rage = null; if (q) perform(p, "flee", setTh(_pth, q.x, q.z, r, true)); }
    return true;
  }
  // rarely, and then the town talks about it (nightradio.js)
  function news(p, r, why) {
    const R = CBZ.nightRadio, F = CBZ.frontier; if (!R || !R.tell || !p.name || !r.name) return;
    let at = ""; try { const i = F && F.townHere ? F.townHere(p.pos.x, p.pos.z) : -1; at = i >= 0 ? F.places[i][0] : CBZ.cityEcon && CBZ.cityEcon.districtAt ? CBZ.cityEcon.districtName(CBZ.cityEcon.districtAt(p.pos.x, p.pos.z)) : ""; } catch (e) { at = ""; }
    R.tell("shots:" + p.name, ["Shots were fired" + (at ? " in " + at.replace(/^The /, "the ") : "") + " today.", p.name + " drew on " + r.name + ".", why === "blood" ? "They say it was for a death in the family." : "It began with fists, they say."]);
  }
  /* THE ERRAND ITSELF. Whoever has a grudge goes over: mostly it is words, now and
     then a shove, seldom fists, and only for blood more than that. */
  function quarrel(p, foe) {
    if (!ordinary(p)) return "";
    if (bloodFor(p, foe)) { p.rage = foe; p.state = "fight"; return "blood"; }
    const h = hash01(p, 0x9A2 + Math.floor((CBZ.now || 0) / 17000) % 977), hot = Math.max(0, (p.aggr || 0.4) - 0.5), q = posOf(foe);
    if (h < 0.05 + hot * 0.3) { p.rage = foe; p.state = "fight"; holster(p); return "fists"; }
    if (q) EXEC.face(p, q.x, q.z);
    if (h < 0.3 + hot * 0.3) { EXEC.verb("shove", p, foe, {}); vsay(p, "shoved", foe); return "shove"; }
    p.pause = Math.max(p.pause || 0, 2.4); if (CBZ.voice && CBZ.voice.react) { try { CBZ.voice.react(p, "bumped", { by: foe }); } catch (e) {} } return "words";
  }

  // ============================================================
  //  NPC-vs-NPC GRUDGES (aigoals' feud) — memory.grudge, decaying in the brain.
  //  The brain keys grudges by id; the city keeps the one ref it needs to hunt.
  // ============================================================
  function grudge(victim, offender, amt) {
    const b = BR();
    if (!b || !victim || !offender || victim === offender || victim.dead || offender.dead) return 0;
    if (!adopt(victim)) return 0;
    const v = b.memory.grudge(victim, offender, amt == null ? 0.6 : amt);
    // the NPC feud target (aigoals goFeud). The player's own reckoning is
    // social.js's ambush (relPlayer) — a feud never hunts the player.
    if (!isPlayerActor(offender) && (!victim._feud || victim._feud === offender || v >= b.memory.grudge(victim, victim._feud))) victim._feud = offender;
    return v;
  }
  // the NPC this body is out for, while the grudge is still hot (> 0.25)
  function feud(p) {
    const b = BR();
    const f = p && p._feud;
    if (!b || !f) return null;
    if (f.dead || b.memory.grudge(p, f) < 0.25) { p._feud = null; return null; }
    return f;
  }

  // ============================================================
  //  MORALE — a set, a unit, your crew: ONE body of nerve.
  // ============================================================
  function memberDown(p) {
    const b = BR();
    if (!b || !b.morale || !p) return;
    const grp = groupOf(p);
    if (!grp) return;
    try { b.morale.death(grp, p); } catch (e) {}
  }
  function broken(p) {
    const b = BR();
    if (!b || !b.morale || !b.morale.broken || !p || p.dead) return false;
    if (!adopt(p) || !groupOf(p)) return false;
    try { return !!b.morale.broken(p); } catch (e) { return false; }
  }
  function moraleOf(p) {
    const b = BR();
    if (!b || !b.morale || !p || !adopt(p)) return 1;
    try { return b.morale.of(p); } catch (e) { return 1; }
  }

  // ============================================================
  //  FACTIONS / ATTITUDES / REPUTATION
  //  turf.js owns the gang relation graph (drift, gang-up-on-the-leader); the
  //  brain's attitude table is fed from it so witnesses, threat and retaliation
  //  read ONE answer. brain.rep per gang faction is the player's standing.
  // ============================================================
  function repKey(gid) { return "gang:" + gid; }
  function repStanding(gid) {
    const b = BR(); if (!b || !b.rep) return null;
    const r = b.rep.get(repKey(gid));
    return Math.max(-100, Math.min(100, Math.round((r.respect - r.hostility) * 100)));
  }
  // a standing delta (-100..100 scale) → rep: goodwill first pays down
  // hostility, then builds respect; harm first spends respect, then builds
  // hostility (and a little fear — hurting a set makes it wary of you).
  function repAddStanding(gid, amt) {
    const b = BR(); if (!b || !b.rep || !amt) return repStanding(gid);
    const r = b.rep.get(repKey(gid));
    const d = amt / 100;
    let dr, dh;
    if (d > 0) { dh = -Math.min(r.hostility, d); dr = d + dh; }
    else { dr = -Math.min(r.respect, -d); dh = -d + dr; }
    b.rep.add(repKey(gid), { respect: dr, hostility: dh, fear: d < 0 ? -d * 0.2 : 0 });
    return repStanding(gid);
  }
  function syncFactions() {
    const b = BR(); if (!b || !b.social || !b.social.setAttitude) return;
    const gangs = CBZ.cityGangs || [];
    const pg = g.playerGang;
    for (let i = 0; i < gangs.length; i++) {
      const A = gangs[i]; if (!A || A.absorbed) continue;
      const fa = "gang:" + A.id;
      // rep is the truth; gang.standing is its persisted mirror. A value that
      // changed under us (a loaded save) is folded back into rep once.
      if (A._repStanding == null || A.standing !== A._repStanding) {
        const want = A.standing || 0, have = repStanding(A.id);
        if (want !== have) repAddStanding(A.id, want - have);
      }
      A.standing = A._repStanding = repStanding(A.id);
      if (A.boss && !A.boss.dead && b.social.setLeader) b.social.setLeader(fa, A.boss);
      for (let j = i + 1; j < gangs.length; j++) {
        const B2 = gangs[j]; if (!B2 || B2.absorbed) continue;
        const v = CBZ.cityAtWar && CBZ.cityAtWar(A.id, B2.id) ? -1 : CBZ.cityAreAllied && CBZ.cityAreAllied(A.id, B2.id) ? 0.6 : -0.25;
        b.social.setAttitude(fa, "gang:" + B2.id, v);
      }
      // the set toward the player: riding with them / standing / provoke / war
      let vp;
      if (A.playerFriendly || A.isPlayer || (pg && pg.founded && pg.id === A.id)) vp = 0.8;
      else {
        vp = Math.max(-1, Math.min(1, (A.standing || 0) / 100 - (A.provoke || 0) * 0.6 - Math.min(5, A.hostility || 0) * 0.08));
        if (pg && pg.founded && CBZ.cityAtWar && CBZ.cityAtWar(A.id, pg.id)) vp = -1;
      }
      b.social.setAttitude(fa, "player", vp);
      b.social.setAttitude(fa, "civilians", -0.1, true);
      b.social.setAttitude("civilians", fa, -0.3, true);
      b.social.setAttitude(fa, "police", -0.6);
    }
  }

  // ============================================================
  //  PER-FRAME: brain clock (pumps landed reports), morale, holster escalation,
  //  shove timers, faction sync, releasing parked/culled rigs.
  // ============================================================
  let _subFor = null, _facT = 0;
  function subscribe() {
    const b = BR();
    if (!b || _subFor === b || !b.social || !b.social.onReport) return;
    _subFor = b;
    // VISUAL landing only. The consequence (stars / dispatch / npcWanted) is
    // the CITY LAW router's: it subscribes to the same channel.
    b.social.onReport(GAME, function (rep) {
      const p = rep && rep.witness;
      if (!p || p.kind === "cop") return;
      if (p.reportState) landVisual(p, rep);
      else { p.witnessSev = 0; p.witnessType = null; p.callT = 8; }
    });
  }
  let _farDt = 0, _farN = 0;
  function update(dt) {
    const b = BR(); if (!b) return;
    // the street brain runs wherever the street is: Gang City and the
    // islands (the crowd is city/peds.js's in both; GAME is the brain's
    // namespace, not the mode)
    if (!econ()) return;
    ensureExec(); subscribe(); defineOnce();
    b.clock(typeof g.elapsed === "number" ? g.elapsed : (CBZ.now || 0) / 1000);
    if (b.morale && b.morale.tick) b.morale.tick(dt);
    _facT -= dt;
    const sync = _facT <= 0;
    if (sync) { _facT = 2; syncFactions(); }
    // (phone pool: the near list, city/peds.js, every frame; the whole
    // roster on a faction sync and one frame in four, on the banked time)
    let peds = CBZ.cityPeds || [], d = dt, full = true;
    const nearL = CBZ.cityPedsNear && CBZ.cityPedsNear();
    if (nearL) {
      _farDt += dt; _farN++;
      if (sync || (_farN & 3) === 0) { d = Math.min(_farDt, 0.3); _farDt = 0; for (let i = 0; i < nearL.length; i++) nerveOf(nearL[i])._cbNear = _farN; }
      else { peds = nearL; full = false; }
    }
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p) continue;
      const pd = full && nearL && nerveOf(p)._cbNear !== _farN ? d : dt;
      if (sync && p._brain && nerveOf(p)._cbSig && nerveOf(p)._cbSig.crew) crewNerve(p, p._brain.personality);
      if (p._holster) tickHolster(p);
      if (nerveOf(p)._cbShoveT > 0) { nerveOf(p)._cbShoveT -= pd; if (nerveOf(p)._cbShoveT <= 0 && p.state === "confront" && !p.rage) p.state = "walk"; }
      if (nerveOf(p)._cbSig && (p._parked || p.culled)) release(p);
    }
  }
  if (CBZ.onUpdate) CBZ.onThird(33.9, update);   // just before peds (34): the clock is fresh for every think
  function reset() {
    const peds = CBZ.cityPeds || [];
    for (let i = 0; i < peds.length; i++) if (peds[i]) release(peds[i]);
    _facT = 0; NEWS.length = 0;
  }

  CBZ.cityBrain = {
    adopt: adopt, release: release, reset: reset, update: update,
    exec: EXEC, crime: crime, hearBang: hearBang, think: think, threat: threat, perform: perform, respond: respond,
    watch: watch, gather: gather, guardsUp: guardsUp, gasp: gasp, hide: hide, unwatch: endWatch, blow: blow, fistsAt: fistsAt, retaliate: retaliate, harmOf: harmOf, holster: holster, unholster: unholster, gunGate: gunGate, fistsOnly: fistsOnly, quarrel: quarrel, ordinary: ordinary, drawsFor: drawsFor,
    dismiss: dismiss, homeOf: homeOf,
    grudge: grudge, feud: feud,
    memberDown: memberDown, broken: broken, moraleOf: moraleOf,
    standing: repStanding, addStanding: repAddStanding, syncFactions: syncFactions,
    cancelWitness: cancelWitness, beginReport: beginReport, keepCall: keepCall, accuse: accuse, found: found,
    _t: { reactDelay: reactDelay, hash01: hash01, groupOf: groupOf, sideOf: sideOf, archOf: archOf },
  };
  CBZ.cityDismiss = dismiss;
  if (typeof module !== "undefined" && module.exports) module.exports = CBZ.cityBrain;
})();
