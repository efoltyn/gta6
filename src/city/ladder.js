/* ============================================================
   city/ladder.js - CBZ.cityLadder: the city's body for the DEMAND LADDER.

   The decisions are CBZ.brain.demand's (systems/brain.js): demand -> warn
   -> show -> act, and what the player DID is the answer each frame. This
   file is only the city half: it reads the player off the game (how far,
   how fast, gun out, gun on THIS man, swinging, paid, still inside) and
   carries the answer out on a city ped (walk up, hold and face, draw,
   square up, fight, flee, walk off, grab and throw out).

     cityLadder.begin(ped, kind, opts) -> entry | null    (against the player)
       opts: everything demand.begin takes, plus
         inside()      true while the player is still where he must not be
         outDir()      {x,z} the way OUT (a throw sends him that way)
         take          $ a mugger wants (rob; default a pocketful)
         onAct(ped, r) the caller's own act (return true: handled)
         onEnd(ped, r) after it ends, any way
     cityLadder.of(ped) -> entry | null   cityLadder.cancel(ped)
     cityLadder.pay(ped)                  hand a mugger what he asked for
     cityLadder.hold(ped, dt) -> bool     peds.js think(): the ladder owns him
     cityLadder.robbed(ped, cash, item)   peds.js cityRobPed: he remembers it
       (HE COMES BACK FOR IT below)
     cityLadder.threat() / giveUp() / broke()   HANDS UP BEFORE A GANG below

   A mugging is paid with a DECISION on the mugger ("Pay $40", E), never a
   line. Everything else is the player's body: walk out, put the gun away,
   run, swing, draw.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;
  const LIVE = [];
  const BACK = [];          // posted staff walking back to the post they left
  let T = 0;

  function PA() { return CBZ.city && CBZ.city.playerActor; }
  function D() { return CBZ.brain && CBZ.brain.demand; }
  function hyp(x, z) { return Math.sqrt(x * x + z * z); }

  /* ---- the gun at his hip: "don't make me pull it" means it is in the
     leather until SHOW. Only a gun he really carries. */
  function holster(ped, on) {
    if (!ped) return;
    if (on) {
      if (ped.armed && !ped._holstered && CBZ.actorHolster) { CBZ.actorHolster(ped, true); ped._ladHolstered = true; }
      return;
    }
    if (ped._holster && !ped.dead) {                 // the street brain's own holster record
      const h = ped._holster; ped._holster = null;
      ped.armed = true; ped.weapon = h.weapon; ped.ammo = h.ammo;
      if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(ped);
    }
    if (ped._holstered && CBZ.actorHolster) CBZ.actorHolster(ped, false);
    ped._ladHolstered = false;
  }

  function begin(ped, kind, opts) {
    const DM = D(), pa = PA();
    if (!DM || !ped || ped.dead || !pa || pa.dead) return null;
    if (ped._ladder) return ped._ladder;
    opts = opts || {};
    const e = {
      ped: ped, kind: kind, opts: opts, c: null, act: "hold", t: 0, paid: false,
      take: opts.take != null ? opts.take | 0 : 0, post: null, after: null, afterT: 0,
    };
    // a rooted post (city/occupy.js interior staff, a doorman) steps off it
    if (ped.staffPost) {
      e.post = ped.staffPost;
      ped._occupyPost = ped._occupyPost || { x: e.post.x, z: e.post.z, face: e.post.face };
      ped.staffPost = null;
    }
    ped.pause = 0; ped.path = null; ped.approach = null; ped._squareUp = null;
    try { e.c = DM.begin(ped, pa, kind, opts); } catch (err) { e.c = null; }
    if (!e.c) { if (e.post) ped.staffPost = e.post; return null; }
    if (kind === "rob" && !e.take) e.take = Math.max(10, Math.min(g.cash | 0, 20 + ((Math.random() * 70) | 0)));
    // he has a gun and the ladder starts below SHOW: it is still on his belt
    if (e.c.armed && e.c.step !== "show" && e.c.step !== "act") holster(ped, true);
    ped._ladder = e;
    LIVE.push(e);
    return e;
  }

  function finish(e, r) {
    const ped = e.ped;
    const i = LIVE.indexOf(e); if (i >= 0) LIVE.splice(i, 1);
    if (ped._ladder === e) ped._ladder = null;
    ped.poseAimBack = ped.state === "fight" && ped.armed ? ped.poseAimBack : false;
    // a man who never drew puts it back where it was
    if (ped._ladHolstered && ped.state !== "fight") holster(ped, false);
    if (e.post && !ped.dead) {
      if (ped.state === "fight" || ped.rage) { /* occupy.js re-roots him when it stands down */ }
      else BACK.push({ ped: ped, post: e.post, t: 0 });
    }
    if (e.opts.onEnd) { try { e.opts.onEnd(ped, r || null, e); } catch (err) {} }
  }
  function cancel(ped) {
    const e = ped && ped._ladder;
    if (!e) return;
    const DM = D(); if (DM) { try { DM.cancel(ped); } catch (err) {} }
    finish(e, null);
  }

  /* ---- the player, as the ladder reads him ---------------------------- */
  const S = { dist: 99, speed: 0, armed: false, aiming: false, attacking: false, paid: false, inside: undefined, fled: false, handsUp: false };
  function read(e) {
    const P = CBZ.player, ped = e.ped;
    const dx = P.pos.x - ped.pos.x, dz = P.pos.z - ped.pos.z;
    S.dist = hyp(dx, dz);
    S.speed = P.driving ? 12 : (+P.speed || 0);
    S.armed = !!(CBZ.cityHasGun && CBZ.cityHasGun());
    // the gun on HIM (peds.js's gunpoint sweep marks the man in the cone)
    S.aiming = S.armed && !!ped._covered && !!(CBZ.isAimingWeapon && CBZ.isAimingWeapon());
    // a swing at him in reach, or he was just hit by the player
    S.attacking = ((P._fighting || 0) > 0 && S.dist < 2.6) || !!(ped.rage && ped.rage.isPlayer);
    S.paid = e.paid;
    S.inside = e.opts.inside ? !!e.opts.inside() : undefined;
    S.fled = !!P.driving && S.dist > 12;
    S.handsUp = !!g._citySurrender;
    return S;
  }

  /* ---- the body ------------------------------------------------------- */
  function hold(ped, P) {
    ped.state = "confront"; ped.speed = 0; ped.path = null;
    ped.target.set(ped.pos.x, 0, ped.pos.z);
    if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(ped, P.pos.x, P.pos.z, 0.5);
  }
  function walkAt(ped, P, stopAt) {
    const dx = P.pos.x - ped.pos.x, dz = P.pos.z - ped.pos.z, d = hyp(dx, dz) || 1;
    if (d <= stopAt) { hold(ped, P); return; }
    ped.state = "confront"; ped.path = null;
    ped.target.set(P.pos.x - dx / d * stopAt * 0.8, 0, P.pos.z - dz / d * stopAt * 0.8);
  }
  function walkOff(ped, P) {
    let dx = ped.pos.x - P.pos.x, dz = ped.pos.z - P.pos.z;
    const d = hyp(dx, dz) || 1; dx /= d; dz /= d;
    ped.state = "walk"; ped.path = null; ped.pause = 0;
    ped.target.set(ped.pos.x + dx * 22, 0, ped.pos.z + dz * 22);
    ped.reactCD = Math.max(ped.reactCD || 0, 12);
  }
  function fight(ped) {
    const pa = PA();
    ped.poseAimBack = false;
    ped.rage = pa; ped.state = "fight"; ped.alarmed = Math.max(ped.alarmed || 0, 4);
    if (ped.target && pa) ped.target.set(pa.pos.x, 0, pa.pos.z);
  }
  // GRABBED AND THROWN OUT: his hands in your collar (CBZ.verbs grab, held a
  // beat, then thrown the way out). No verbs on the page: the old origins.js
  // toss, a ballistic launch through the physics air channel.
  function throwOut(e, P) {
    const ped = e.ped, pa = PA();
    let dir = e.opts.outDir ? e.opts.outDir() : null;
    if (!dir) { const dx = P.pos.x - ped.pos.x, dz = P.pos.z - ped.pos.z, d = hyp(dx, dz) || 1; dir = { x: dx / d, z: dz / d }; }
    const V = CBZ.verbs;
    let S0 = null;
    if (V && V.start && !P.driving) { try { S0 = V.start("grab", ped, pa, { holdFor: 0.7, then: "throw", dir: dir }); } catch (err) { S0 = null; } }
    if (!S0) {
      const ph = P._phys = P._phys || {};
      ph.air = true; ph.down = 0;
      ph.vx = dir.x * 5.2; ph.vz = dir.z * 5.2; ph.vy = 3.4; ph.spin = 5;
      if (CBZ.shake) CBZ.shake(0.25);
    }
    hold(ped, P);
  }

  function apply(e, r, P) {
    const ped = e.ped;
    const a = r.act;
    if (a) e.act = a;
    if (r.step === "act" || r.step === "done") {
      if (r.step === "act" && e.opts.onAct) { let h = false; try { h = !!e.opts.onAct(ped, r, e); } catch (err) {} if (h) return; }
      switch (a) {
        case "shoot": holster(ped, false); fight(ped); break;
        case "beat": case "chase":
          fight(ped);
          if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(ped, 12, "assault");
          if (e.kind === "rob") e.after = "take";
          break;
        case "throw": throwOut(e, P); e.after = "thrown"; break;
        case "shove": {
          const V = CBZ.verbs;
          if (V && V.start) { try { V.start("shove", ped, PA(), {}); } catch (err) {} }
          hold(ped, P);
          break;
        }
        case "flee": ped.poseAimBack = false; ped.state = "flee"; if (CBZ.cityFleeFrom) CBZ.cityFleeFrom(ped, P.pos.x, P.pos.z); ped.reactCD = Math.max(ped.reactCD || 0, 10); break;
        // a mugger walks off with it; a man on a post (a door, a corner, a
        // detail) just stands back down where he is
        case "leave": default: ped.poseAimBack = false; if (e.kind === "rob") walkOff(ped, P); else { ped.state = "idle"; ped.speed = 0; } break;
      }
      return;
    }
    switch (a) {
      case "approach": walkAt(ped, P, e.c.talkR || 1.8); break;
      case "close": walkAt(ped, P, 1.1); ped.poseAimBack = false; break;
      // the gun really comes out: the discipline (systems/actorweapons.js) is
      // what shows a city body's gun, and it shows it only when told why. Left
      // untold, "Get out or I'll shoot" was said with the gun still hidden.
      case "draw": case "aim":
        holster(ped, false); hold(ped, P);
        if (ped.armed) {
          ped.poseAimBack = true;
          if (CBZ.gunDiscipline && CBZ.gunDiscipline.trigger) { try { CBZ.gunDiscipline.trigger(ped, "ward", 3); } catch (err) {} }
        }
        break;
      default: hold(ped, P);
    }
  }

  // after the act: a mugger who beat you down goes through your pockets; a
  // man thrown out who walks straight back in gets it again, harder
  function after(e, dt, P) {
    e.afterT += dt;
    const ped = e.ped;
    if (e.after === "take") {
      const down = (P.ko || 0) > 0 || (P._phys && P._phys.down > 0);
      const d = hyp(P.pos.x - ped.pos.x, P.pos.z - ped.pos.z);
      if (down && d < 2.4 && !ped.dead && ped.rage) {
        const take = Math.min(g.cash | 0, Math.max(e.take, 10) * 2);
        if (take > 0 && CBZ.city) { CBZ.city.addCash(-take); ped.cash = (ped.cash || 0) + take; if (CBZ.sfx) CBZ.sfx("coin"); }
        ped.rage = null; ped.state = "flee"; if (CBZ.cityFleeFrom) CBZ.cityFleeFrom(ped, P.pos.x, P.pos.z);
        ped._mugFleeT = 5; ped.snitch = Math.min(ped.snitch || 0, 0.1);
        return true;
      }
      return e.afterT > 25 || ped.dead || !ped.rage;
    }
    if (e.after === "thrown") {
      if (e.afterT < 4.5) return false;
      if (e.opts.inside && e.opts.inside() && !ped.dead) {
        // he came back in: no more asking
        const o = Object.assign({}, e.opts, { start: "show", act: "beat" });
        ped._ladder = null;
        const ne = begin(ped, e.kind, o);
        if (ne && !ne.post) ne.post = e.post;
      }
      return true;
    }
    return true;
  }

  const AFTER = [];
  function step(dt) {
    T += dt;
    const P = CBZ.player, DM = D();
    if (!P || !DM) return;
    for (let i = LIVE.length - 1; i >= 0; i--) {
      const e = LIVE[i], ped = e.ped;
      const gone = !ped || (CBZ.cityPeds && CBZ.cityPeds.indexOf(ped) < 0);     // the city was rebuilt under him
      if (gone || ped.dead || ped.ko > 0 || ped.culled || P.dead || ped.surrender || ped.companion || ped.recruited) {
        if (gone) { if (ped) ped._ladder = null; LIVE.splice(i, 1); continue; }
        if (ped && ped.surrender) { try { DM.cancel(ped); } catch (err) {} }
        finish(e, null); continue;
      }
      // something else already started the fight (he was hit, his set rallied)
      if (ped.rage && !ped.rage.isPlayer) { try { DM.cancel(ped); } catch (err) {} finish(e, null); continue; }
      e.t += dt;
      let r = null;
      try { r = DM.step(ped, dt, read(e)); } catch (err) { r = null; }
      if (!r) { finish(e, null); continue; }
      apply(e, r, P);
      if (r.step === "act" || r.step === "done") {
        const keep = e.after;
        finish(e, r);
        if (keep) AFTER.push(e);
      }
    }
    for (let i = AFTER.length - 1; i >= 0; i--) { if (after(AFTER[i], dt, P)) AFTER.splice(i, 1); }
    // posted staff back onto the post, walking (never a pop)
    for (let i = BACK.length - 1; i >= 0; i--) {
      const b = BACK[i], ped = b.ped;
      b.t += dt;
      if (!ped || ped.dead || ped._ladder || ped.rage || ped.staffPost) { BACK.splice(i, 1); continue; }
      const d = hyp(ped.pos.x - b.post.x, ped.pos.z - b.post.z);
      if (d < 0.45 || b.t > 14) {
        if (d < 0.45) { ped.staffPost = b.post; ped.state = "idle"; ped.speed = 0; }
        BACK.splice(i, 1); continue;
      }
      ped.state = "walk"; ped.path = null; ped.target.set(b.post.x, 0, b.post.z);
    }
  }

  // peds.js think(): while he is on the ladder the routine brain stays off
  // him (his last answer is re-held; the step above is the decision)
  function holdThink(ped) {
    const e = ped._ladder;
    if (e && e.kind === "hands" && H.men.indexOf(ped) >= 0) return true;
    if (!e || LIVE.indexOf(e) < 0) { ped._ladder = null; return false; }
    if (ped.rage) return false;
    return true;
  }

  /* ---- the mugging: paying is a decision ------------------------------ */
  function pay(ped) {
    const e = ped && ped._ladder;
    if (!e || e.kind !== "rob") return false;
    const amt = Math.min(g.cash | 0, e.take);
    if (amt <= 0) return false;
    if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(-amt);
    ped.cash = (ped.cash || 0) + amt;
    if (CBZ.sfx) CBZ.sfx("coin");
    e.paid = true;
    ped.snitch = Math.min(ped.snitch || 0, 0.1);    // a robber does not call the cops on you
    if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(ped, 10, "robbery");
    return true;
  }
  let registered = false;
  function registerPay() {
    const I = CBZ.interactions;
    if (registered || !I || !I.register) return;
    registered = true;
    I.register("ped", {
      id: "ladder-pay", slot: "e", prio: 95,
      canShow: function (p) { const e = p && p._ladder; return !!(e && e.kind === "rob" && !e.paid && !e.opts.noPay && (g.cash | 0) > 0); },
      label: function (p) { const e = p._ladder; return "Pay $" + Math.min(g.cash | 0, e ? e.take : 0); },
      onSelect: function (p) { pay(p); },
    });
  }

  /* ---- ON A PHONE THE ANSWER STANDS BY THE THUMB, and nothing else does (city/interactions.js dockWords). Three men stood
     before him, asked for a hundred and fifty dollars, and the glass said Grab, Punch, Shove, Tackle: he could fight them or
     run, and never pay. First in the row, before whoever else would like a word. `opts.words()`: the caller's own answers. */
  function answers() {
    const P = CBZ.player; if (!g || g.state !== "playing" || !P || P.dead || !P.pos) return null;
    let e = null, bd = 7;
    for (let i = 0; i < LIVE.length; i++) { const q = LIVE[i]; if (q.kind !== "rob" || q.opts.noPay || !q.ped || q.ped.dead || q.ped.rage) continue; const d = hyp(P.pos.x - q.ped.pos.x, P.pos.z - q.ped.pos.z); if (d < bd) { bd = d; e = q; } }
    if (!e) return null;
    const set = [], n = Math.min(g.cash | 0, e.take), ped = e.ped;
    if (!e.paid) { if (n > 0) set.push({ id: "ladder-pay", label: "Pay $" + n, fn: function () { pay(ped); } }); const more = e.opts.words ? e.opts.words(e) : null; if (more) for (let i = 0; i < more.length; i++) set.push(more[i]); const up = CBZ.wayOut && CBZ.wayOut.offer ? CBZ.wayOut.offer() : null; if (up) set.push(up); }
    return { name: ped.nameKnown && ped.name ? String(ped.name) : "", set: set };
  }
  (CBZ.dockWords = CBZ.dockWords || []).unshift(answers);

  /* ---- HE COMES BACK FOR IT (owner: "someone you robbed comes back and
     demands it"). A man you robbed remembers what you took (peds.js
     cityRobPed calls robbed()). If he has the nerve, or friends to bring, he
     comes back a while later, once he has found you, and runs the same
     ladder a mugger runs, with what you took as the take: "Give it back."
     Paying it back is the decision on him (E); walking, running, drawing and
     swinging are your body, and the ladder reads them. His friends walk up
     with him and stand with him, and when it comes to hands theirs are in
     it. A meek man on his own never comes back. ---- */
  const OWED = [];
  const BACK_MIN = 50, BACK_SPREAD = 110, BACK_GIVEUP = 600, FIND_R = 70;
  const BACK_LINES = {
    demand: ["Give it back.", "That's mine. Give it back."],
    warn: ["I said give it back."],
    show: ["Last chance."],
    comply: ["That's right."],
    fled: ["Yeah, run."],
  };
  let backT = 0;
  function robbed(ped, cash, item) {
    if (!ped || ped.dead || ped.vendor || ped.kind === "cop" || ped.companion || ped.recruited) return;
    if ((cash | 0) <= 0 && !item) return;
    for (let i = 0; i < OWED.length; i++) if (OWED[i].ped === ped) { OWED[i].cash += cash | 0; return; }
    OWED.push({ ped: ped, cash: cash | 0, item: item || "", due: T + BACK_MIN + Math.random() * BACK_SPREAD, t0: T });
    if (OWED.length > 12) OWED.shift();
  }
  function freeBody(p) {
    return !!(p && !p.dead && p.pos && p.group && !p._ladder && !p.rage && !p.companion && !p.recruited && !p.staffPost &&
      !p._islandPost && !p.vendor && p.kind !== "cop" && !p._iOnly && !p.controlled && !p.inCar && !p.surrender &&
      !((p.ko || 0) > 0) && !p.restraint && !p._custodyJob && !p._order && p.state !== "flee");
  }
  // who he brings: his own set first, then the hard men standing with him
  function friendsOf(ped) {
    const L = CBZ.cityPeds || [], out = [];
    for (let pass = 0; pass < 2 && out.length < 2; pass++) {
      for (let i = 0; i < L.length && out.length < 2; i++) {
        const p = L[i];
        if (p === ped || out.indexOf(p) >= 0 || !freeBody(p)) continue;
        const d = hyp(p.pos.x - ped.pos.x, p.pos.z - ped.pos.z);
        if (pass === 0 ? !(ped.gang && p.gang === ped.gang && d < 30) : !(d < 18 && (p.aggr || 0) >= 0.35)) continue;
        out.push(p);
      }
    }
    return out;
  }
  function comeBack(o) {
    const ped = o.ped, P = CBZ.player;
    const friends = friendsOf(ped);
    const nerve = (ped.aggr || 0) + friends.length * 0.2;
    if (nerve < 0.45) return true;                  // he lets it go
    const take = Math.max(10, Math.min(g.cash | 0, o.cash || 20));
    const men = [];
    const lead = begin(ped, "rob", {
      take: take, lines: BACK_LINES, leaveR: 0, patience: [45, 4, 3], friends: friends.length,
      hard: friends.length >= 2 || (ped.aggr || 0) > 0.75,
      // his friends' hands are in it when his are
      onAct: function (p, r) {
        for (let i = 0; i < men.length; i++) {
          const f = men[i];
          if (!f || f.dead) continue;
          cancel(f);
          if (r && (r.act === "beat" || r.act === "shoot" || r.act === "chase")) { f.rage = PA(); f.state = "fight"; }
        }
        return false;
      },
      // paid back, or it is over another way: they go with him
      onEnd: function (p, r) {
        for (let i = 0; i < men.length; i++) if (men[i] && men[i]._ladder) cancel(men[i]);
        if (r && r.outcome === "complied" && CBZ.cityRelShift) { try { CBZ.cityRelShift(p, "paid", 0.4); } catch (e) {} }
      },
    });
    if (!lead) return false;
    for (let i = 0; i < friends.length; i++) {
      const e = begin(friends[i], "rob", { take: take, silent: true, noPay: true, leaveR: 0, patience: [45, 4, 3], hard: true });
      if (e) men.push(friends[i]);
    }
    return true;
  }
  function tickBack(dt) {
    backT -= dt;
    if (backT > 0 || !OWED.length) return;
    backT = 1;
    const P = CBZ.player;
    if (!P || P.dead || P.driving || g.busted) return;
    // one at a time: nobody comes back while somebody is already in your face
    for (let i = 0; i < LIVE.length; i++) if (LIVE[i].kind === "rob" && !LIVE[i].opts.noPay) return;
    for (let i = OWED.length - 1; i >= 0; i--) {
      const o = OWED[i], ped = o.ped;
      const gone = !ped || ped.dead || ped.culled || (CBZ.cityPeds && CBZ.cityPeds.indexOf(ped) < 0) || T - o.t0 > BACK_GIVEUP;
      if (gone) { OWED.splice(i, 1); continue; }
      if (T < o.due || !freeBody(ped)) continue;
      if (hyp(P.pos.x - ped.pos.x, P.pos.z - ped.pos.z) > FIND_R) continue;      // he has not found you
      if (comeBack(o)) OWED.splice(i, 1);
      return;
    }
  }

  /* ---- HANDS UP BEFORE A GANG (owner: "So how does surrendering to gang members even work?" It did not: only the police and
     the army took it, and a crew shot the man with his hands in the air.)

     The button is city/wayout.js's one "Surrender". From then on they are this record's: whoever of the crew was after you
     stops in the same frame (the trigger asks as well: peds.js npcAttack) and keeps his gun on you. The nearest walks up, holds
     you up for what you carry (CBZ.verbs mug: the money goes from your hand to his) and pats you down (frisk: the gun off your
     belt). What you get for it is what you did to them, judge():
       nothing much      a shove and "get off the block", and they let you walk (LET)
       one of theirs,    a beating with their hands, and that settles it
       or a rival who came armed
       several, a war, or the boss    they shoot you where you stand
     Run or draw at any point and they fire again. What they took is on the man who took it. */
  const H = { ph: "", t: 0, gang: null, lead: null, men: [], armed: false, cashed: false, patted: false, tries: 0, tryT: 0, S: null, scanT: 0, x: 0, z: 0, hp: 0, shot: null, verdict: "", far: false };
  const LET = { id: null, t: 0, at: 0, x: 0, z: 0, scanT: 0, stay: 0, told: false, turf: false };
  const TOOK = [];
  const J = { boss: false, dead: 0, robbed: false, rel: 0, turf: false, armed: false, provoke: 0, standing: 0, temper: 0 };
  const GRUDGE_DAYS = 3, BOSS_DAYS = 12;

  // what they make of you. Only blood gets you killed, and nobody is let off for it
  function judge(q) {
    if (q.boss) return "kill";
    let s = q.dead > 0 ? 2 + q.dead : 0;
    s += q.rel >= 2 ? 1.5 : q.rel === 1 ? 0.75 : 0;
    if (q.turf) s += 0.5;
    if (q.armed) s += 0.5;
    if (q.robbed) s += 1;
    if (q.provoke > 0.7 && !q.dead) s += 0.75;
    if (q.standing < -30) s += 0.5;
    s += Math.max(-0.5, Math.min(0.5, q.temper));
    return q.dead > 0 && s >= 5 ? "kill" : s >= 2 ? "beat" : "go";
  }
  function facts(G) {
    const P = CBZ.player, day = CBZ.worldDay ? CBZ.worldDay() : 0, W = G.wrong, mine = CBZ.cityPlayerGangId ? CBZ.cityPlayerGangId() : null, at = CBZ.cityGangOf ? CBZ.cityGangOf(P.pos.x, P.pos.z) : null;
    J.boss = G.hisBoss != null && day - G.hisBoss <= BOSS_DAYS;
    J.dead = G.hisDead > 0 && day - (G.hisDay || 0) <= GRUDGE_DAYS ? G.hisDead : (G.hostility || 0) >= 2.5 || W && W.what === "killed" ? 1 : 0;
    J.robbed = !!(W && W.what !== "killed");
    J.rel = !mine || mine === G.id ? 0 : CBZ.cityAtWar && CBZ.cityAtWar(mine, G.id) || G.warRemain > 0 && G.warWith === mine ? 2 : CBZ.cityAreAllied && CBZ.cityAreAllied(mine, G.id) ? 0 : 1;
    J.turf = !!(at && at.id === G.id); J.armed = H.armed; J.provoke = G.provoke || 0;
    J.standing = CBZ.cityGangStanding ? CBZ.cityGangStanding(G.id) || 0 : 0;
    J.temper = G.boss && !G.boss.dead && G.boss.aggr != null ? (G.boss.aggr - 0.9) * 5 : 0;
    return J;
  }

  function atYou(a) { return !!a && (a === PA() || a === CBZ.player); }
  function armsOn(p) { const e = p._ladder; return atYou(p.rage) || !!e && (e.kind === "turf" || e.kind === "rob") && !p.rage; }
  function theirs(p) {
    return !!(p && p.gang && p.pos && p.group && !p.dead && !(p.ko > 0) && !p.companion && !p.recruited && !p._nightJob && !p._jumpIn && !p._beats &&
      !p.restraint && !p.surrender && !p.inCar && !p.controlled && !p.culled);
  }
  function sees(p, P) {
    return !CBZ.clearLineOfFire || CBZ.clearLineOfFire(p.pos.x, (p.pos.y || 0) + 1.5, p.pos.z, P.pos.x, (P.pos.y || 0) + 1.4, P.pos.z);
  }
  // the nearest of them who is after you, or holds you up, and has you in sight
  function threat() {
    const P = CBZ.player, L = CBZ.cityPeds; if (H.ph || !P || P.dead || !L) return null;
    let b = null, bd = 40;
    for (let i = 0; i < L.length; i++) {
      const p = L[i]; if (!theirs(p) || !armsOn(p)) continue;
      const d = hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z); if (d < bd && sees(p, P)) { bd = d; b = p; }
    }
    return b;
  }
  function word(p, text) { if (p && CBZ.citySay) CBZ.citySay(p, text, null, 2.4); }
  // (the routine brain stays off him while he holds this: holdThink)
  function keep(p) {
    if (p._ladder) cancel(p);
    p._ladder = { ped: p, kind: "hands", opts: {}, c: null };
    p.rage = null; p.mem = null; p.alarmed = 0; p.pause = 0; p.path = null;
    if (H.men.indexOf(p) < 0) H.men.push(p);
  }
  function loose(p) { if (p._ladder && p._ladder.kind === "hands") p._ladder = null; p.poseAimBack = false; }
  function collect(all) {
    const P = CBZ.player, L = CBZ.cityPeds;
    for (let i = 0; i < L.length && H.men.length < 10; i++) {
      const p = L[i]; if (!theirs(p) || p.gang !== H.gang.id || H.men.indexOf(p) >= 0 || !(all || armsOn(p)) || p.rage && !atYou(p.rage)) continue;
      if (hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z) < (all ? 15 : 45)) keep(p);
    }
  }
  function nearestMan(armed) {
    const P = CBZ.player; let b = null, bd = 1e9;
    for (let i = 0; i < H.men.length; i++) { const p = H.men[i]; if (armed && !(p.armed && p.ammo !== 0)) continue; const d = hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z) + Math.abs((p.pos.y || 0) - (P.pos.y || 0)) * 4; if (d < bd) { bd = d; b = p; } }
    return b;
  }
  function phase(k) { H.ph = k; H.t = 0; }
  function open(G, armed) {
    const P = CBZ.player; H.gang = G; H.armed = armed; H.men.length = 0; H.lead = null; H.S = null; H.shot = null; H.cashed = H.patted = H.far = false;
    H.tries = 0; H.tryT = 0; H.scanT = 0.5; H.verdict = ""; H.x = P.pos.x; H.z = P.pos.z; if (LET.id === G.id) LET.id = null;
  }
  function giveUp() {
    const m = threat(), G = m && CBZ.cityGangById ? CBZ.cityGangById(m.gang) : null; if (!G) return false;
    open(G, !!(CBZ.cityHasGun && CBZ.cityHasGun())); LET.told = false;
    if (H.armed && CBZ.cityHolster) CBZ.cityHolster(true);
    collect(false); H.lead = m; phase("hold"); word(m, "Keep them up. Don't move.");
    return true;
  }
  function unfist(p) { p._beats = false; holster(p, false); }
  function stopAll() { const S = H.S; H.S = null; if (S) S.cancel(); if (H.shot) { H.shot.done = true; H.shot = null; } }
  // it is over, one way or another: nobody of them is on you
  function done() {
    stopAll();
    for (let i = 0; i < H.men.length; i++) { const p = H.men[i]; if (p._beats) unfist(p); loose(p); if (atYou(p.rage)) p.rage = null; if (!p.dead && (p.state === "confront" || p.state === "fight")) p.state = "idle"; }
    H.men.length = 0; H.lead = null; H.ph = "";
  }
  // you ran, or you drew
  function broke() {
    if (!H.ph) return; const G = H.gang, pa = PA(); stopAll();
    for (let i = 0; i < H.men.length; i++) { const p = H.men[i]; if (p._beats) unfist(p); loose(p); if (p.dead || p.ko > 0) continue; p.rage = pa; p.state = "fight"; p.attackCD = Math.min(p.attackCD || 0, 0.3); }
    H.men.length = 0; H.lead = null; H.ph = ""; if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(G.id, 0.5);
  }
  function letGo() {
    const G = H.gang, P = CBZ.player;
    for (let i = 0; i < H.men.length; i++) { const p = H.men[i]; p.hunting = false; if (p.raidT > 1) p.raidT = 1; }
    done(); calm(G);
    LET.id = G.id; LET.t = 60; LET.at = CBZ.now || 0; LET.x = P.pos.x; LET.z = P.pos.z; LET.scanT = 0; LET.stay = 0; LET.told = false; LET.turf = J.turf;
  }
  function calm(G) { G.provoke = 0; G.hostility = 0; G.strikeT = Math.max(G.strikeT || 0, 90); if (G._tw) G._tw.stage = 0; }

  function takeCash() {
    const n = g.cash | 0, p = H.lead; H.cashed = true; if (n <= 0 || !p) return;
    CBZ.city.addCash(-n); p.cash = (p.cash || 0) + n; if (CBZ.sfx) CBZ.sfx("coin");
    if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(p, 10, "robbery");
  }
  const NOGUN = /fist|hand|none/i;
  // the one you had in your hand, or the first on your belt
  function takeGun() {
    H.patted = true; const L = CBZ.weaponInventory || [], p = H.lead; let id = CBZ.currentWeaponId;
    if (!id || NOGUN.test(id) || L.indexOf(id) < 0) { id = null; for (let i = 0; i < L.length && !id; i++) if (L[i] && !NOGUN.test(L[i])) id = L[i]; }
    if (!id || !p || !CBZ.lockWeapon || CBZ.lockWeapon(id) === false) return;
    TOOK.push({ ped: p, id: id }); if (TOOK.length > 6) TOOK.shift();
    if (CBZ.sfx) CBZ.sfx("reload");
  }
  // his hands on you; whichever way it ends the next one is asked for when this one is over
  function hands(verb, opts, dt) {
    if ((H.tryT -= dt) > 0) return; H.tryT = 0.35; H.tries++;
    const V = CBZ.verbs, pa = PA(); if (!V || !V.start || !pa) { H.tries = 99; return; }
    opts.far = 3; opts.onEnd = function (S) { if (H.S === S) H.S = null; };
    const S = V.start(verb, H.lead, pa, opts); H.S = S && !S.done ? S : null;
  }
  function fists(p) {
    loose(p); if (p.armed) { p._holster = { weapon: p.weapon, ammo: p.ammo }; p.armed = false; p.weapon = null; if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(p); }
    p._beats = true; p.rage = PA(); p.state = "fight"; p.attackCD = 0.2 + 0.25 * H.men.indexOf(p);
  }
  function cover(p, P) {
    hold(p, P); if (!p.armed) return;
    p.poseAimBack = true; if (CBZ.gunDiscipline && CBZ.gunDiscipline.trigger) CBZ.gunDiscipline.trigger(p, "ward", 3);
  }
  function sentence(P) {
    const G = H.gang, q = facts(G), max = P.maxHp || 200, gun = nearestMan(true);
    let v = H.verdict || judge(q); if (v === "kill" && !gun) v = "beat";
    // (nobody hits a man who can hardly stand: he is sent off)
    if (v === "beat" && (P.hp < 0.3 * max || H.far)) v = "go";
    H.verdict = v;
    if (v === "kill") { H.lead = gun; word(gun, q.boss ? "This is for the boss." : "You killed our people."); }
    else if (v === "beat") word(H.lead, LET.told ? "I told you to walk." : q.dead ? "That was my friend you killed." : q.robbed ? "You stole from us." : "You picked the wrong block.");
    else word(H.lead, q.turf ? "Now get off this block." : "Now walk.");
    LET.told = false; phase("word");
  }
  function strikeUp(P) {
    H.hp = P.hp; H.x = P.pos.x; H.z = P.pos.z; let n = 0;
    while (n < 3) { let b = null, bd = 9; for (let i = 0; i < H.men.length; i++) { const p = H.men[i], d = hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z); if (!p._beats && d < bd) { bd = d; b = p; } } if (!b) break; fists(b); n++; }
    if (!n) { letGo(); return; }
    if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(H.lead, 12, "assault"); phase("beat");
  }

  function handsStep(dt) {
    letStep(dt);
    for (let i = TOOK.length - 1; i >= 0; i--) { const q = TOOK[i], p = q.ped; if (!p.dead || !p.pos) continue; TOOK.splice(i, 1); if (CBZ.cityDropItem) CBZ.cityDropItem(p.pos.x + 0.5, p.pos.z, { weaponId: q.id, y: p.pos.y }); }
    if (!H.ph) return;
    const P = CBZ.player; if (P.dead || g.busted) { done(); return; }
    H.t += dt;
    if ((H.scanT -= dt) <= 0) { H.scanT = 0.5; collect(false); }
    for (let i = H.men.length - 1; i >= 0; i--) {
      const p = H.men[i], own = p._beats || H.shot && H.shot.asker === p;
      if (p.dead || p.ko > 0 || p.culled || p.restraint || p.surrender || CBZ.cityPeds.indexOf(p) < 0 || !own && (!p._ladder || p._ladder.kind !== "hands" || p.rage && !atYou(p.rage))) {
        if (p._beats) unfist(p); loose(p); H.men.splice(i, 1); if (H.lead === p) { const S = H.S; H.S = null; if (S) S.cancel(); H.lead = null; } continue;
      }
      if (own) continue;
      if (p.rage) { p.rage = null; p.mem = null; }
      if (p !== H.lead || H.ph !== "walk" && !H.S) cover(p, P);
    }
    if (!H.men.length) { done(); return; }
    if (!H.lead) { H.lead = nearestMan(false); if (H.ph === "take") phase("walk"); }
    const lead = H.lead;
    switch (H.ph) {
      case "hold": if (H.t > 0.8) { const n = nearestMan(false); H.lead = n || lead; phase("walk"); } break;
      case "walk": {
        walkAt(lead, P, 1.5); if (lead.armed) lead.poseAimBack = true;
        if (hyp(lead.pos.x - P.pos.x, lead.pos.z - P.pos.z) < 2.2 && Math.abs((lead.pos.y || 0) - (P.pos.y || 0)) < 1.3) phase("take");
        else if (H.t > 16) { H.far = true; sentence(P); }                 // (no way up to you)
        break;
      }
      case "take":
        if (H.S) { if (H.S.age > 9) H.S.cancel(); break; }
        if (!H.cashed && (g.cash | 0) > 0 && H.tries < 6) hands("mug", { how: lead.armed ? "gun" : "ask", onOutcome: function (S, o) { if (o === "took") takeCash(); } }, dt);
        else if (!H.patted && H.tries < 12) hands("frisk", { onOutcome: function (S, o) { if (o === "frisked") takeGun(); } }, dt);
        else sentence(P);
        break;
      case "word":
        if (H.verdict === "go") {
          if (H.S) break;
          if (H.far || H.cashed === "shoved") { if (H.t > 0.7) letGo(); break; }
          if (H.t > 0.5) { H.cashed = "shoved"; H.tryT = 0; hands("shove", {}, dt); }
        } else if (H.verdict === "beat") { if (H.t > 0.9) strikeUp(P); }
        else if (!H.shot) {
          // (his draw is cinematics.js's: real rounds from where he stands, and time enough to run)
          if (H.t > 0.6) { loose(lead); H.shot = CBZ.cinematicShoot ? CBZ.cinematicShoot(lead, null, { window: 1.3, rounds: 3, dmg: (P.maxHp || 200) * 1.8 }) : null; if (!H.shot) broke(); }
        } else if (H.t > 4) broke();
        break;
      case "beat": {
        if (CBZ.cityHasGun && CBZ.cityHasGun() || hyp(P.pos.x - H.x, P.pos.z - H.z) > 9) { broke(); break; }
        let n = 0; for (let i = 0; i < H.men.length; i++) if (H.men[i]._beats) n++;
        if (!n) { broke(); break; }                                       // (you put them all down: then it is the guns)
        const max = P.maxHp || 200, down = (P.ko || 0) > 0 || !!(P._phys && P._phys.down > 0.5);
        if (down && H.t > 2 || P.hp <= 0.25 * max || H.hp - P.hp >= 0.45 * max || H.t > 14) {
          for (let i = 0; i < H.men.length; i++) { const p = H.men[i]; if (p._beats) { unfist(p); keep(p); } }
          H.gang.hisDead = 0; H.far = true; H.verdict = "go"; facts(H.gang); word(lead, J.turf ? "Now get off this block." : "Stay away from us."); phase("word");
        }
        break;
      }
    }
  }
  /* THEY LET YOU GO, and mean it: no corner of theirs picks you up again while you walk (peds.js asks lets()). A gun in your
     hand, or a blow or a shot at one of them, and it was never said. Whoever stays standing on their block is told once. */
  function lets(id) { return LET.id != null && LET.id === id; }
  function letStep(dt) {
    if (LET.id == null) return; LET.t -= dt; if ((LET.scanT -= dt) > 0) return; LET.scanT = 0.5;
    const G = CBZ.cityGangById ? CBZ.cityGangById(LET.id) : null, P = CBZ.player;
    if (!G || P.dead || LET.t <= 0 || G.provoke > 0.05 || CBZ.cityHasGun && CBZ.cityHasGun()) { LET.id = null; return; }
    let b = null, bd = 10;
    for (let i = 0; i < G.members.length; i++) {
      const p = G.members[i]; if (!p || p.dead || !p.pos) continue;
      if ((p._pHitT || 0) > LET.at) { LET.id = null; return; }
      if (atYou(p.rage)) { p.rage = null; p.mem = null; if (p.state === "fight") p.state = "idle"; }
      const d = hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z); if (d < bd && theirs(p)) { bd = d; b = p; }
    }
    if (!LET.turf || !b || P.ko > 0 || P._phys && P._phys.down > 0 || hyp(P.pos.x - LET.x, P.pos.z - LET.z) > 14) return;
    LET.stay += 0.5;
    if (!LET.told && LET.stay > 10) { LET.told = true; word(b, "I said walk."); }
    else if (LET.stay > 18) {
      LET.stay = 0; if (P.hp < 0.5 * (P.maxHp || 200)) return;
      open(G, false); collect(true); if (!H.men.length) return; H.lead = b; H.verdict = "beat"; H.cashed = H.patted = true; LET.told = true; sentence(P);
    }
  }

  CBZ.cityGangLets = lets;
  CBZ.cityLadder = {
    begin: begin, cancel: cancel, pay: pay, hold: holdThink, robbed: robbed,
    owed: function () { return OWED.map(function (o) { return { name: o.ped && o.ped.name, cash: o.cash, in: Math.max(0, Math.round(o.due - T)) }; }); },
    of: function (ped) { return (ped && ped._ladder) || null; },
    live: LIVE, answers: answers,
    // hands up before a gang (city/wayout.js has the button and the arms)
    threat: threat, giveUp: giveUp, broke: broke, handsOff: done, judge: judge,
    held: function () { return !!H.ph && H.ph !== "beat"; },
    hands: function () { return { phase: H.ph, verdict: H.verdict, men: H.men.length, lead: H.lead, let: LET.id, letFor: LET.t }; },
  };

  if (CBZ.onUpdate) CBZ.onUpdate((CBZ.PRIO && CBZ.PRIO.after) ? CBZ.PRIO.after(CBZ.PRIO.PED_BRAIN, 3) : 34.3, function (dt) {
    if (!g || !(CBZ.economyMode && CBZ.economyMode())) return;   // Gang City and the islands
    registerPay();
    if (g.state && g.state !== "playing") return;
    step(Math.min(0.1, dt || 0));
    if (CBZ.player && CBZ.player.pos) handsStep(Math.min(0.1, dt || 0));
    tickBack(Math.min(0.1, dt || 0));
  });
})();
