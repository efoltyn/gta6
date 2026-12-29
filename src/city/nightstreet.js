/* ============================================================
   city/nightstreet.js — THE STREET AFTER DARK. (Gang City, Frontier)

   Owner (2026-12-21): "cool things at motels and apartments once sleeping is
   needed, because nighttime is dark and you can get robbed, beat up, killed,
   attacked by bums, gangsters etc."

   The parts existed and never met. A lone pickpocket walked up at any hour
   (city/peds.js), a mugging could be paid with a decision (city/ladder.js), one
   vagrant in six hunts (systems/predator.js), and none of them knew whether the
   lamp over you was lit. This file is who is out at night, where they stand,
   what they want with you, and what it costs to sleep in the wrong place. It
   owns no fight, no walk and no voice of its own: bodies are off the city's own
   roster, steered through the seams that are there (`controlled` + `_navOk`:
   city/pednav.js), the money is asked for on the demand ladder, a beating is
   city/combat.js and systems/vitals.js, and how lit a spot is is CBZ.lightAt.

   THE PACK. Two or three grown men take a dark place near your way and wait: a
   lighter clicks in there, and that is all. You come down their street and they
   step out onto it ahead of you; you do not, and they walk the block and come
   upon you ("Him." "Nobody with him."). A lamp is worth what the people under it
   are worth: with a soul about it keeps you, on an empty street it does not.
   Whether you are worth it is what they can see (rules.mark): what you show,
   what you carry, that you are alone, limping, asleep on your feet, unlit, in
   the wrong quarter; against it a gun in your hand, an officer, company, a
   lamp, a name on the street. Worth it, and they come along behind you. Their
   steps are the only warning. They close where it is darkest, or where for a
   while nobody has come by, one talks, the
   others stand where you would run. Then it is yours:
     hand it over   half of what is in your pockets (E on the man who talks)
     run            a hard crew comes after you; light and people end it
     fight          you against two or three
     bluff          F: reach for your belt. With a gun there it is no bluff
   Beaten, you go down, they stop, every pocket is emptied, and you come round
   on the same ground most of an hour later, hurt and limping. The money is on
   the man who took it. (A crew's men do not leave you lying for an hour: they walk to
   their car, and you are on your feet again in time to see which way it goes.)
   What sends them off at any point before that: a gun drawn, an officer, a lamp
   and people, your torch in their faces. Go low and slip aside in the black and
   they lose you: they walk to where they last had you. The dark works for you
   too.

   THE HOMELESS MAN. At dusk they move off the pavements into the alleys. One
   gets up and comes over to you, slowly. The harmless ones and the others have
   the same walk and the same first words; you find out at arm's length. Five
   dollars and he tells you what he has seen: who waits for you, and where; or who
   went through your coat while you slept, and that man still has it on him.

   THE ONE WHO KILLS (city/peds.js, systems/predator.js) is in your part of town
   one night in six, and comes only if there is nobody about. Never on the first
   night of a life, and the paper has had it that same evening.

   CORNERS. A crew stands three or four to a corner of its own ground, under
   the lamp, where you can see them: walk up to it and you are told to go round.
   OFFICERS are few: the night watch is
   less than half the day's.

   SLEEP (city/propuse.js asks CBZ.nightStreet.sleep before the clock moves).
   Your own bed and a room you paid for are safe, unless somebody is after you:
   then they may come to the door. A car is a risk. A bench gets you robbed, and so
   does a doorway, where a man lies down when his legs go and there is no bench.

   A child is never followed, never robbed, never one of them.

   API  CBZ.nightStreet
     rules            the decisions, pure: mark, next, take, bluff, night
     pack()           the crew that is out now, or null   state()  what is on
     sleep(where)     { kind, x, z, lot } -> { event, phase, tired, note, after } | null
     rough(kind)      sleep where you are: "bench" | "car" | "ground"
     took()           who has what was taken off you asleep, for tools
     hunters()        who would come to your door
     reset()
   Flag: CONFIG.NIGHT_STREET (?cfg_NIGHT_STREET=0)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.NIGHT_STREET == null) CFG.NIGHT_STREET = true;
  const hyp = Math.hypot;
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  /* ================================================================ RULES
     Numbers in, a decision out. Nothing here touches the world
     (tools/night-danger-check.mjs runs them on their own). */
  const DARK = 0.30, LIT = 0.55;
  const rules = {
    /* HOW GOOD A MARK YOU ARE, 0..1, and why. 0.5 is worth getting up for. */
    mark: function (s) {
      if (s.driving || s.indoors || s.child) return { score: 0, why: s.child ? "child" : s.driving ? "driving" : "indoors" };
      let v = 0.18;
      v += 0.26 * clamp01(Math.log10(1 + Math.max(0, s.cash) / 40) / 1.9);      // what a pocket looks like: $40 a little, $3000 all of it
      v += 0.20 * clamp01(s.shows);                                             // the coat, the watch, the roll you just counted
      /* A LAMP PROTECTS YOU BY WHO SEES YOU UNDER IT. Every street in the city is lit (a lamp each thirteen metres, city/props.js),
         and the lamp alone took a third off whatever you were worth: fourteen crews a night stood in an alley and went home, and in
         ten nights in the lit quarters nobody ever said a word to you. At three in the morning, with no soul about, it lights him up for them. */
      const eyes = clamp01((s.crowd || 0) / 2);
      if (s.alone !== false) v += 0.10 + 0.14 * (1 - eyes);
      if (s.limp) v += 0.16;
      v += 0.12 * clamp01(((s.tired || 0) - 60) / 30);
      v += 0.22 * (1 - clamp01(s.lit / 0.45));
      v += 0.20 * clamp01(s.rough);
      v -= 0.34 * clamp01((s.lit - 0.45) / 0.35) * (0.3 + 0.7 * eyes);
      v -= 0.10 * Math.min(5, s.crowd || 0);
      v -= 0.20 * clamp01(((s.level || 0) - 20) / 60);
      if (!(s.cash > 20) && !(s.shows > 0.3)) v -= 0.30;                        // they can smell an empty pocket
      let why = "";
      if (s.gun) { v -= 0.70; why = "armed"; }
      if (s.cop < 45) { v -= 0.70; why = "police"; }
      return { score: clamp01(v), why: why };
    },
    /* WHAT THEY DO NEXT. s: { t (s in this state), n, down (how many of them),
       hard, d, front (they are ahead of him), fast (he is running), seen, lostT, lit, litT, gun, cop, crowd, off (indoors or in a
       car), offT, lamped (s of your beam on them), score, lowT (s it has been too low),
       shots (a gun going off about here), shout (s since a window opened), bolted (s they have all been running), beaten } */
    next: function (st, s) {
      if (st === "take") return null;                      // (it is done; the rest is you lying there)
      if (s.day) return ["done", "morning"];
      if (s.shots && st !== "beat" && st !== "lost") return ["scatter", "shots"];
      const lit = (s.crowd >= 1 && s.litT > 5) || (s.litT > 2 && s.crowd >= 2) || (!s.hard && s.litT > 24);
      if (st === "lurk" || st === "prowl") {
        if (s.gun && s.d < 14) return ["scatter", "armed"];
        if (s.cop < 30) return ["scatter", "police"];
        // you go everywhere at a run (5 m/s): nobody follows that. They step out as you come
        if (s.fast) {
          if (s.seen && s.score >= 0.5 && s.d < (s.front ? 19 : 9)) return ["close", "he is running into them"];
          return s.d > 48 && !s.front || s.d > 95 ? ["done", "he ran past"] : null;
        }
        // (walking your way, they let you go by first)
        if (s.seen && s.d < 26 && s.score >= 0.5) return s.d < 5 ? ["close", "walked into them"] : s.t > 1.5 && !s.front ? ["follow", "worth it"] : null;
        // (he does not come this way: they go and walk the block he is on. Waiting for him to come by, nineteen in twenty never saw him)
        if (st === "lurk" && s.t > 9 && s.d < 60 && s.score >= 0.5) return ["prowl", "walking the block"];
        return s.t > (st === "prowl" ? 70 : 120) && s.d > 26 || s.d > 95 ? ["done", "nobody came"] : null;
      }
      if (st === "follow" || st === "close") {
        if (s.gun) return ["scatter", "armed"];
        if (s.cop < 36) return ["scatter", "police"];
        if (s.off && s.offT > 1.5) return ["scatter", "gone inside"];
        if (lit) return ["scatter", "too much light"];
        if (s.lostT > 5) return ["lost", "lost him"];
        if (s.d > 52) return ["lost", "too far"];
      }
      if (st === "follow") {
        if (s.lamped > 0.6) return s.hard || s.n > 2 ? ["close", "seen: now or never"] : ["scatter", "a light in their faces"];
        if (s.lowT > 4) return ["scatter", "not worth it"];     // (people about for a moment is not people about)
        if (s.t > 6 && s.lit < DARK && s.crowd < 2 && s.d < 22 && s.lostT < 1) return ["close", "dark enough"];
        // (nowhere on this street is it dark, but it is empty: the ones who mean it do not wait long for that)
        if (s.t > (s.hard ? 10 : 17) && s.crowd < 1 && s.cop > 60 && s.d < 22 && s.lostT < 1) return ["close", "nobody about"];
        return s.t > 60 ? ["scatter", "no good place"] : null;
      }
      if (st === "scene") return s.cop < 26 ? ["scatter", "police"] : s.crowd >= 4 && s.litT > 2 ? ["scatter", "people"] : null;
      if (st === "close") return s.d < 2.6 ? ["scene", "in his face"] : s.t > 16 ? ["scatter", "he is too quick"] : null;
      if (st === "beat") {
        if (s.down * 2 >= s.n) return ["scatter", "half of them down"];
        if (s.beaten) return ["take", "he is down"];
        if (s.shout > (s.hard ? 14 : 5)) return ["scatter", "somebody shouted"];
        if (s.bolted > 1.5) return ["scatter", "shots"];        // (somebody else brought a gun: they are gone already)
        if (s.litT > 1.2 && (s.crowd >= 3 || s.cop < 45)) return ["scatter", "people"];
        if (s.cop < 26 || (s.gun && !s.hard)) return ["scatter", s.gun ? "armed" : "police"];
        return s.d > 44 || s.lostT > 7 || s.t > 45 ? ["scatter", "he got away"] : null;
      }
      return null;
    },
    /* what it costs. Handed over, half the roll (they do not count it twice);
       beaten, all of it. A man can carry only so much on him. */
    take: function (cash, beaten) {
      cash = Math.max(0, cash | 0);
      return beaten ? Math.min(cash, 20000) : Math.min(cash, Math.max(40, Math.min(5000, Math.round(cash * 0.5))));
    },
    /* A HAND GOING TO YOUR BELT. s: { gun (there is one there), nerve 0..1
       (theirs), hard, n, lit, limp, level }. In the dark they cannot see that
       there is nothing under the shirt. */
    bluff: function (s) {
      if (s.gun) return !(s.hard && s.nerve > 0.92);
      return 0.62 + 0.16 * (1 - clamp01(s.lit / 0.4)) + 0.30 * clamp01((s.level || 0) / 80) - (s.limp ? 0.22 : 0) - (s.hard ? 0.24 : 0) - 0.05 * ((s.n || 2) - 2) > s.nerve;
    },
    /* A NIGHT ASLEEP. s: { kind own | motel | bed | car | bench | ground,
       hunted, lit, rough, cash, roll, roll2 (0..1, the night's own hash) } ->
       { event, hour, lose (share of your cash), tired (what is left of it) }
         door    whoever is after you is outside
         window  somebody at the car
         rifled  you slept through it
         hands   you wake with a hand in your pocket
         noise   (a cheap room) half the night through the wall
         tried   (a cheap room) the door was open when you woke
       grade: what the room cost (city/lodging.js): "cheap" | "good" | null.
       car: yours stands before the door (city/lodging.js cityLodgingCarFront): whoever
       is after you knows it, and whoever tries doors goes to another one.
       next: what comes through the wall (city/motelnight.js: "" is quiet, null when
       nobody can say and the roll decides).
       poor: you wake half rested. warned: the clerk rang before they were at
       your door. */
    night: function (s) {
      const out = { event: null, hour: 2 + s.roll2 * 2.6, lose: 0, tired: s.kind === "car" ? 25 : s.kind === "bench" || s.kind === "ground" ? 35 : 0 };
      if (s.kind === "own" || s.kind === "motel" || s.kind === "bed") {
        // a clerk remembers a face for twenty dollars; your own door does not talk. One who is paid to stay awake sends fewer of them on, and rings
        const good = s.grade === "good", cheap = s.grade === "cheap";
        if (s.hunted && s.roll < (s.kind === "own" || good ? 0.35 : cheap ? 0.8 : 0.6) + (s.car ? 0.15 : 0)) { out.event = "door"; out.warned = good; return out; }
        if (cheap) {
          if (s.cash > 0 && s.roll > (s.car ? 0.97 : 0.92 - 0.12 * s.rough)) { out.event = "tried"; out.lose = 0.3 + 0.3 * s.rough; out.tired = 20; out.poor = true; }
          else if (s.next != null ? s.next : s.roll2 < 0.62) { out.event = "noise"; out.tired = 28; out.poor = true; }
          else out.tired = 8;
        }
        return out;
      }
      if (!(s.cash > 0)) return out;
      const dark = 1 - clamp01(s.lit / 0.6), worth = s.cash < 25 ? 0.6 : 1;
      if (s.kind === "car") { if (s.roll < (0.06 + 0.30 * s.rough + 0.16 * dark) * worth) out.event = "window"; return out; }
      if (s.roll < (0.55 + 0.30 * s.rough + 0.12 * dark) * worth) {
        out.event = s.roll2 < 0.55 ? "rifled" : "hands";
        if (out.event === "rifled") out.lose = 0.75 + 0.25 * s.rough;
      }
      return out;
    },
  };

  /* ================================================================ THE PLACE */
  const ROUGH = { projects: 1, industrial: 0.9, residential: 0.45, commercial: 0.4, core: 0.15 };
  const city = function () { return g.mode === "city" && CBZ.city && CBZ.city.arena; };
  function roughAt(A, x, z) {
    let d = null; try { d = A && A.districtAt ? A.districtAt(x, z) : null; } catch (e) {}
    return d && ROUGH[d.kind] != null ? ROUGH[d.kind] : 0.55;
  }
  const lightAt = function (x, z, y) { return CBZ.lightAt ? CBZ.lightAt(x, z, y) : 0.5; };
  function groundY(A, x, z) { const y = A.groundHeightAt ? +A.groundHeightAt(x, z) : 0; return isFinite(y) ? y : 0; }
  const nightOn = function () { return (CBZ.nightAmount || 0) > 0.55; };
  const PA = function () { return CBZ.city && CBZ.city.playerActor; };
  // the night this is: one number for every hash, the same on both sides of
  // midnight (the sky's day turns over at six in the morning: core/daynight.js)
  function nightNo() { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }
  let draw = 0;
  function hash(salt) { draw++; return CBZ.hash01 ? CBZ.hash01(nightNo() * 7.13 + 0.5, draw * 3.77 + 0.5, salt) : 0.5; }

  /* A DARK PLACE near (x, z) between r0 and r1 metres off, with walls about it
     (nobody waits in an open field), where you cannot see from here. Into SPOT.
     `ahead`: a heading to try first. */
  function builtUp(A, x, z) {
    const q = CBZ.alleyGapAt ? CBZ.alleyGapAt(x, z) : null;
    if (q) { if (q.inside) return -1; if (q.w < 30) return q.w < 9 ? 1 : 0.5; }
    const L = A.shopLots || [];
    for (let i = 0; i < L.length; i++) { const l = L[i]; if (Math.abs(l.cx - x) < 24 && Math.abs(l.cz - z) < 24) { const b = l.building || l, w = (b.w || l.w || 12) / 2 + 0.6, d = (b.d || l.d || 12) / 2 + 0.6; if (Math.abs((isFinite(b.ox) ? b.ox : l.cx) - x) < w && Math.abs((isFinite(b.oz) ? b.oz : l.cz) - z) < d) return -1; return 0.4; } }
    return underDeck(A, x, z) ? 0.8 : 0;
  }
  // under a road that is carried over the ground (a bridge, a flyover)
  let decksOf = null, decks = [];
  function underDeck(A, x, z) {
    if (decksOf !== A) { decksOf = A; decks = (A.roads || []).filter(function (r) { return r && (r.elevated || r.deckLo != null) && isFinite(r.x) && isFinite(r.z); }); }
    for (let i = 0; i < decks.length; i++) {
      const r = decks[i], a = r.vertical ? z - r.z : x - r.x, b = r.vertical ? x - r.x : z - r.z;
      if (Math.abs(a) > (r.len || 0) / 2 || Math.abs(b) > (r.w || 10) / 2 - 0.5) continue;
      const deck = r.deckLo != null ? r.deckLo : r.y != null ? r.y : r.h != null ? r.h : NaN;
      if (deck - groundY(A, x, z) > 3.4) return true;
    }
    return false;
  }
  const SPOT = { x: 0, z: 0, y: 0, lit: 1, ok: false };
  // `way`: a place he comes past, where he is seen from there (they stood behind three corners from the street he took)
  function darkSpot(A, x, z, y, r0, r1, tries, ahead, wide, way) {
    SPOT.ok = false; let best = -1;
    for (let i = 0; i < tries; i++) {
      const a = ahead != null && i * 2 < tries ? ahead + (hash(11) - 0.5) * (wide || 1.3) : hash(11) * Math.PI * 2, r = r0 + hash(12) * (r1 - r0);
      const px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r, w = builtUp(A, px, pz);
      if (w <= 0) continue;
      const py = groundY(A, px, pz); if (Math.abs(py - y) > 4) continue;
      const lit = lightAt(px, pz, py); if (lit > DARK) continue;
      let s = (1 - lit) + 0.5 * w; if (way && !(CBZ.wallBetween && CBZ.wallBetween(px, pz, way.x, way.z, py + 1.4))) s += 1;
      if (s > best && hidden(px, pz)) { best = s; SPOT.x = px; SPOT.z = pz; SPOT.y = py; SPOT.lit = lit; SPOT.ok = true; }
    }
    return SPOT.ok;
  }

  /* ================================================================ WHAT THEY SEE OF YOU */
  const S = { t: 0, n: 0, down: 0, hard: false, d: 99, front: false, fast: false, seen: false, lostT: 0, lit: 1, litT: 0, gun: false, cop: 99, crowd: 0, off: false, offT: 0, lamped: 0, score: 0, lowT: 0, shots: false, bolted: 0, shout: 0, beaten: false, day: false,
    cash: 0, shows: 0, alone: true, limp: false, tired: 0, rough: 0.5, level: 0, indoors: false, driving: false, child: false };
  let lastCash = null, showT = 0; const ABOUT = [];
  function childPlayer(P) { return !!((CBZ.cityIsChild && CBZ.cityIsChild(P)) || (CBZ.charIsChild && CBZ.playerChar && CBZ.charIsChild(CBZ.playerChar))); }
  function look(A, P, dt) {
    const x = P.pos.x, z = P.pos.z, y = P.pos.y || 0;
    S.driving = !!(P.driving || P._aircraft);
    S.indoors = !!(CBZ.nightSight && CBZ.nightSight.inside && CBZ.nightSight.inside(x, z, y));      // (a dark house is still a house)
    S.off = S.driving || S.indoors;
    S.lit = lightAt(x, z, y);
    S.gun = !!(CBZ.cityHasGun && CBZ.cityHasGun()) || !!(CBZ.isAimingWeapon && CBZ.isAimingWeapon());
    S.cash = g.cash | 0; S.rough = roughAt(A, x, z);
    // money that changed hands where it could be seen: the roll was out
    if (lastCash != null && Math.abs(S.cash - lastCash) >= 50) showT = 75;
    lastCash = S.cash; showT = Math.max(0, showT - dt);
    const drip = CBZ.cityPlayerDrip ? +CBZ.cityPlayerDrip() || 0 : 0;
    S.shows = Math.min(1, clamp01(drip / 120) + (showT > 0 ? 0.5 : 0));
    S.limp = !!((CBZ.vitals && CBZ.vitals.lame && CBZ.vitals.lame(P) < 0.9) || (P.maxHp && P.hp < 0.4 * P.maxHp));
    S.tired = g.tired || 0; S.level = CBZ.cityPlayerLevel ? CBZ.cityPlayerLevel() : 8;
    S.child = childPlayer(P);
    let cop = 99, crowd = CBZ.crowds && CBZ.crowds.near && nightOn() ? CBZ.crowds.near(x, z, 14, ABOUT).length : 0, pals = 0;      // (the street's own people are not on the city's roster: city/streetlife.js)
    const cops = CBZ.cityCops || [], peds = CBZ.cityPeds || [];
    for (let i = 0; i < cops.length; i++) { const c = cops[i]; if (c && !c.dead && !c.inCar && c.pos) { const d = hyp(c.pos.x - x, c.pos.z - z); if (d < cop) cop = d; } }
    // a cruiser with a crew in it (they are in no list of officers until they get out)
    const units = CBZ.cityPoliceUnits ? CBZ.cityPoliceUnits() : null; if (units) for (let i = 0; i < units.length; i++) { const c = units[i]; if (c && c.pos && !c.dead) { const d = hyp(c.pos.x - x, c.pos.z - z); if (d < cop) cop = d; } }
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i]; if (!p || p.dead || p._nightJob || p.ko > 0 || p._parked || p.inCar || !p.pos) continue;
      const dx = p.pos.x - x, dz = p.pos.z - z; if (dx * dx + dz * dz > 196) continue;
      if (p.companion || p.recruited) pals++; else if (!p.vagrant && !p.child && p.state !== "flee") crowd++;
    }
    S.cop = cop; S.crowd = crowd + pals * 2; S.alone = pals === 0 && crowd < 2;
    if (CBZ.cityOutfitIsCop && CBZ.cityOutfitIsCop()) S.cop = Math.min(S.cop, 20);       // in the uniform you are the officer
    S.score = rules.mark(S).score;
    S.day = !nightOn();
  }
  // how fast you are really going over the ground, whatever is moving you
  function pace(P) { return P._nVx == null || stillT > 0.3 ? 0 : hyp(P._nVx, P._nVz); }
  // can this man make you out where you stand? (systems/nightsight.js: 34 m in
  // the light, a fifth of that in the black; four metres is close enough to hear)
  function sees(p, P) {
    const d = hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z);
    if (d < 4) return true;
    const k = CBZ.nightTrack ? Math.max(0, (CBZ.nightTrack(p, P.pos.x, P.pos.z) - 0.5) * 2) : 1;
    // a man walking is heard, and moves against what is behind him; one who
    // stands still, or goes low, is only as visible as he is lit
    const heard = P.crouch || P.prone || !(pace(P) > 1) ? 0 : pace(P) > 3 ? 32 : 23;
    if (d > Math.max(34 * k * (P.crouch || P.prone ? 0.55 : 1), heard)) return false;
    return !(CBZ.wallBetween && CBZ.wallBetween(p.pos.x, p.pos.z, P.pos.x, P.pos.z, (P.pos.y || 0) + 1.4));
  }

  /* ================================================================ THE BODIES
     Off the city's roster, never off the screen: a grown civilian nobody else
     is using, out of your sight. He keeps his name, his face and his pockets;
     what this file changes on him is written down and put back. */
  function free(p) {
    if (!p || p.dead || p.child || p.vagrant || p._killer || p._nightJob || !p.pos || !p.group) return false;
    // somebody's guest, guard, customer or quarry, or not on the street at all
    if (p.enterT > 0 || p.staffPost || p._occupyPost || p._occupyY || p.vip || p._vipGuard || p._milli || p._milliGuard || (p.npcWanted | 0) || p.bounty || p._clubLine || p.rampage || p._op) return false;
    // a man with a job in this (a doorman, a guard), or with a long gun on him, does not go through pockets with his bare hands
    if (p.guard || p.kind === "security" || /security|guard|bouncer|soldier|police/i.test((p.archetype || "") + " " + (p.job || "")) || p.armed && p.weapon && !/^(knife|bat|pistol|revolver|crowbar|machete)/i.test(p.weapon)) return false;
    if (CBZ.cityIsChild && CBZ.cityIsChild(p)) return false;
    return CBZ.npcLife && CBZ.npcLife.draftableCity ? CBZ.npcLife.draftableCity(p) : p.kind === "civilian" && !p.controlled && !p.vendor && !p.gang;
  }
  const HARD = { thug: 1, tweaker: 0.8, hustler: 0.6, dealer: 0.6 };
  function hire(p, job) {
    p._nightWas = { armed: p.armed, weapon: p.weapon, ammo: p.ammo, snitch: p.snitch, base: p.baseSpeed, lent: false };
    p._nightJob = job; p._scene = p._scene || job; p.controlled = true; p._navOk = true;
    p.approach = null; p.path = null; p.pause = 0;
  }
  function loose(p) {                                     // his own brain drives him again; he is still one of them
    p.controlled = false; p._navOk = false; p._boardRun = false; p.path = null; p.finalGoal = null; p.pause = 0;
  }
  function letGo(p) {
    if (!p || !p._nightJob) return;
    if (p._ladder && CBZ.cityLadder) CBZ.cityLadder.cancel(p);
    const w = p._nightWas, job = p._nightJob;
    loose(p); if (p._scene === job) p._scene = null;
    p._nightJob = null; p._nightWas = null; p._nightGoal = null;
    if (p.dead || !w) return;
    p.rage = null; if (p.state !== "flee") p.state = "walk"; p.pause = 0.5;
    p.snitch = w.snitch; p.baseSpeed = w.base;
    // the knife goes back where it came from, unless you took it off him
    if (w.lent && p.weapon === "Knife") { p.armed = w.armed; p.weapon = w.weapon; p.ammo = w.ammo; if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(p); }
  }
  function hold(p, fx, fz) {
    p.state = "idle"; p.speed = 0; p.path = null; p.pause = Math.max(p.pause || 0, 0.4); p._boardRun = false;
    p.target.set(p.pos.x, 0, p.pos.z); p._nightGoal = null;
    if (fx != null && CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, fx, fz, 0.5);
  }
  // peds.js runs a body at a multiple of its own walk, 4 m/s for most: a man who
  // means it does five and a half for as long as this lasts
  const RUN_BASE = 2.9;
  function legs(p, on) { const w = p._nightWas; if (w && w.base > 0) p.baseSpeed = on ? Math.max(w.base, RUN_BASE) : w.base; }
  function go(p, x, z, pace) {                             // pace 0 a walk, 1 a quick one, 2 a run
    p.state = pace === 1 ? "confront" : "walk"; p.pause = 0; p._boardRun = pace === 2; legs(p, pace === 2);
    const q = p._nightGoal;
    if (q && hyp(q.x - x, q.z - z) < 0.9) return;          // (a new goal is a new route: city/pednav.js)
    p._nightGoal = { x: x, z: z }; p.path = null; p.target.set(x, 0, z);
  }
  // a body nobody can see may be somewhere else nobody can see: that is a minute gone by
  function hidden(x, z) { return CBZ.npcMintSafe ? CBZ.npcMintSafe(x, z, 14) : true; }
  function set(p, x, z, A) { p.pos.x = x; p.pos.z = z; p.pos.y = groundY(A, x, z); if (p.group && p.group.position !== p.pos) p.group.position.set(p.pos.x, p.pos.y, p.pos.z); p.target.set(x, 0, z); p.path = null; }

  /* ================================================================ THE PACK */
  let pack = null, coolT = 25, tryT = 0, senseT = 0, stepT = 0;
  const count = { packs: 0, scenes: 0, paid: 0, beaten: 0, bluffed: 0, why: "" };
  function setState(k, st, why) { k.state = st; k.t = 0; k.why = why || ""; count.why = st + ": " + (why || ""); }
  /* WHO THEY ARE. Not whoever stands nearest: the first pack in the real city was
     a shop assistant and a tourist. A man who lives off the street (the city
     deals those out itself: thugs, tweakers, hustlers, dealers) or one with the
     temper for it, from anywhere in town, since nobody saw him walk here; and
     where the street has too few of them, one is made, and goes when it is over. */
  const fit = function (p) { return !!HARD[p.archetype] || (p.aggr || 0) >= 0.5; };
  const FRESH = 4, made = [];
  function draft(A, x, z, n, job, seen) {
    const L = CBZ.cityPeds || [], men = [];
    while (men.length < n) {
      let best = null, bs = 1e9;
      for (let i = 0; i < L.length; i++) {
        const p = L[i];
        if (!free(p) || !fit(p)) continue;
        const d = hyp(p.pos.x - x, p.pos.z - z); if (d > 500) continue;
        const s = d - 60 * (HARD[p.archetype] || 0) - 40 * (p.aggr || 0);
        if (s < bs && (seen || hidden(p.pos.x, p.pos.z))) { bs = s; best = p; }
      }
      if (!best) best = make(A, x, z);
      if (!best) break;
      men.push(best); hire(best, job);
    }
    return men;
  }
  function make(A, x, z) {
    if (made.length >= FRESH || !CBZ.npcLife || !CBZ.npcLife.spawnCity || !A.root) return null;
    const rnd = function () { return hash(41); };
    const p = CBZ.npcLife.spawnCity("cityResident", { x: x + (hash(42) - 0.5) * 2, z: z + (hash(43) - 0.5) * 2, parent: A.root, rng: rnd },
      { archetype: hash(44) < 0.65 ? "thug" : "tweaker", aggr: 0.62 + 0.3 * hash(45), armed: false, wealth: 0.08, bounty: 0 });
    if (!p || p.child) return null;
    p._nightMade = true; made.push(p);
    return p;
  }
  // one that was made goes once nobody can see him go (a dead one stays where he fell)
  function retire() {
    for (let i = made.length - 1; i >= 0; i--) {
      const p = made[i];
      if (p.dead) { made.splice(i, 1); continue; }
      if (p._nightJob || p.rage || p.companion || p.recruited || p.surrender || p.ko > 0 || !hidden(p.pos.x, p.pos.z)) continue;
      const P = CBZ.player; if (!P || !P.pos || hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z) < 60) continue;
      if (nightOn() && ((p.cash || 0) > 60 || p.vagrant && hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z) < 160)) continue;                    // he has your money: he is somebody now, until you find him or the night is over
      made.splice(i, 1); try { CBZ.npcLife.destroyCity(p); } catch (e) {}
      return;
    }
  }
  const WAY = { x: 0, z: 0 };
  function wayOf(P, head, m) { if (head == null) return null; WAY.x = P.pos.x + Math.sin(head) * m; WAY.z = P.pos.z + Math.cos(head) * m; return WAY; }
  function form(A, P) {
    const n = hash(1) < 0.58 ? 2 : 3, moving = pace(P) > 0.8;
    const head = moving && P._nVx != null ? Math.atan2(P._nVx, P._nVz) : null;
    const fast = pace(P) > 3;                       // at a run the place has to be further on, and nearer your line
    if (!darkSpot(A, P.pos.x, P.pos.z, P.pos.y || 0, fast ? 32 : 22, fast ? 60 : 40, 12, head, fast ? 0.6 : 1.3, wayOf(P, head, fast ? 38 : 24))) return null;
    if (CBZ.cityCampaignContractPoint) { let c = null; try { c = CBZ.cityCampaignContractPoint(); } catch (e) {} if (c && hyp(c.x - SPOT.x, c.z - SPOT.z) < 60) return null; }
    const k = { way: head == null ? null : { x: P.pos.x + Math.sin(head) * (fast ? 38 : 24), z: P.pos.z + Math.cos(head) * (fast ? 38 : 24) }, state: "gather", t: 0, x: SPOT.x, z: SPOT.z, men: null, hard: false, nerve: 0.4 + 0.5 * hash(3), take: 0, bluffed: false, why: "", lead: null, loot: 0, side: hash(4) < 0.5 ? -1 : 1 };
    // in a crew's part of town they are the crew's, with a car round the corner (city/gangblood.js)
    const B = CBZ.gangBlood; k.crew = B && hash(12) < 0.7 ? B.street(k.x, k.z) : null; const men = k.crew ? B.crew(k.crew, k.x, k.z, n) : draft(A, k.x, k.z, n, k, false); if (k.crew) men.forEach(function (p) { hire(p, k); });
    if (men.length < 2) { k.men = men; done(k); return null; }
    k.men = men; k.lead = men[0];
    k.hard = k.nerve > 0.72 || (men[0].aggr || 0) > 0.75;
    // one in three has a knife on him; nobody is handed a gun he did not carry
    if (!men[0].armed && hash(5) < 0.34) { men[0].armed = true; men[0].weapon = "Knife"; men[0].ammo = 0; men[0]._nightWas.lent = true; if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(men[0]); }
    for (let i = 0; i < men.length; i++) { const a = i * 2.1; if (hidden(men[i].pos.x, men[i].pos.z)) set(men[i], k.x + Math.sin(a) * 0.9, k.z + Math.cos(a) * 0.9, A); }
    count.packs++;
    return k;
  }
  // a car: only a man at the door can pull you out of it, and only if it stands
  function atTheDoor(k, P) { const l = k.lead, c = P._vehicle; return !!(l && hyp(l.pos.x - P.pos.x, l.pos.z - P.pos.z) < 3.2 && !(Math.abs((c && (c.speed || c.v)) || 0) > 2)); }
  const alive = function (p) { return p && !p.dead && !(p.ko > 0) && !p.culled && !p.surrender; };
  function talker(k) { if (!alive(k.lead)) k.lead = k.men.find(alive) || null; return k.lead; }

  const LINES = {
    demand: ["Everything in your pockets.", "Wallet. Phone. Come on.", "Nobody's coming. Let's have it."],
    warn: ["Don't make this worse.", "There's more of us than you."],
    warnGun: ["Don't make me pull it out."],
    show: ["Last chance."], showGun: ["Last chance."],
    comply: ["Now stay there."], left: ["Leave him."], fled: ["Leave him."], act: ["Get him."],
    gaveup: ["Forget it. Come on."], backoff: ["Whoa. Easy."],
  };
  // what put an end to his asking, in words (nobody walks off in the middle of a sentence for nothing)
  function broke(p) {
    if (!p || p.dead) return "the one who asked is dead"; if (p.ko > 0) return "the one who asked was knocked down"; if (p.surrender) return "his hands are up";
    if (p.rage && !p.rage.isPlayer && p.rage !== PA()) return "the one who asked is fighting " + (p.rage.name || "somebody else");
    return (CBZ.cityPeds || []).indexOf(p) < 0 ? "the one who asked is gone" : "broken off";
  }
  function openScene(k, o) {
    const lead = talker(k); if (!lead || !CBZ.cityLadder) return false;
    k.take = rules.take(g.cash | 0, false); k.bluffed = false;
    const e = CBZ.cityLadder.begin(lead, "rob", Object.assign({
      words: function () { return replies(k); },
      take: k.take, friends: k.men.filter(alive).length - 1, hard: k.hard, coward: false, patience: [5, 4, 2.5], leaveR: 0, lines: LINES,
      onAct: function () { beat(k); return true; },
      onEnd: function (p, r) {
        if (k !== pack || k.state !== "scene") return;
        if (r && r.outcome === "complied") { count.paid++; k.loot = k.take; coolT = 420 + 220 * hash(6); setState(k, "scatter", "paid"); }
        else if (!r || r.outcome !== "acted") setState(k, "scatter", r ? r.outcome : broke(p));
      },
    }, o || {}));
    if (!e) return false;
    setState(k, "scene", "asks for it"); k.asked = lead; count.scenes++;
    return true;
  }
  /* WHAT THE THIRD MAN IS THERE FOR. Two can hit a man at once (systems/melee.js);
     the third had no room and stood four metres off with his fists up, waiting.
     He watches the street: his back to it all, looking one way and then the other,
     and tells them to hurry. So does a man who cannot get at him (a hedge, a wall,
     the others in the way). Hit him, or run past him, and he is one of them again. */
  const QUIET = ["Him.", "That one. On his own.", "There. Come on.", "Nobody with him."];
  const HURRY = ["Hurry up.", "Come on, come on.", "Somebody's going to come."];
  function join(k, p) { const i = k.look.indexOf(p); if (i >= 0) k.look.splice(i, 1); p._nightFar = -4; loose(p); legs(p, true); p.rage = PA(); p.state = "fight"; if (p.rage) p.target.set(p.rage.pos.x, 0, p.rage.pos.z); }
  function lookouts(k, P, dt) {
    // (he staggers under the blows, half a metre this way and that, and the ones hitting him step about: he is running
    // when he has got three and a half metres from where they had him)
    if (hyp(P.pos.x - k.bx, P.pos.z - k.bz) > 3.5) { k.bx = P.pos.x; k.bz = P.pos.z; k.runT = 1; } else k.runT = Math.max(0, k.runT - dt); const still = !(k.runT > 0), close = k.men.some((p) => alive(p) && !k.look.includes(p) && hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z) < 2.3);
    k.loneT = close ? 0 : (k.loneT || 0) + dt; const near = k.loneT < 1.2;
    for (const p of k.men) if (alive(p) && !k.look.includes(p)) { p._nightFar = still && near && hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z) > 2.7 ? (p._nightFar || 0) + dt : Math.min(0, p._nightFar || 0); if (p._nightFar > 2.5) { k.look.push(p); p._nightHp = p.hp; p.rage = null; } }
    for (let i = k.look.length - 1; i >= 0; i--) {
      const p = k.look[i]; if (!alive(p)) { k.look.splice(i, 1); continue; }
      const dx = p.pos.x - P.pos.x, dz = p.pos.z - P.pos.z, d = hyp(dx, dz) || 1;
      if (p.rage || p.hp < p._nightHp - 0.5 || !near || !still && d > 3) { join(k, p); continue; }
      p.controlled = true; p._navOk = true;
      if (d < 2.6 || d > 7) { go(p, P.pos.x + dx / d * 3.6, P.pos.z + dz / d * 3.6, 1); continue; }
      const a = Math.atan2(dx, dz) + Math.sin(k.t * 0.8 + i * 2.6) * 1.1; hold(p, p.pos.x + Math.sin(a) * 6, p.pos.z + Math.cos(a) * 6);
      if (CBZ.citySay && !i) { if (k.voice && !k.saidUp) { k.saidUp = k.saidHurry = true; CBZ.citySay(p, "They've seen us. Come on!"); } else if (!k.saidHurry && k.t > 3.5) { k.saidHurry = true; CBZ.citySay(p, HURRY[Math.min(HURRY.length - 1, (hash(66) * HURRY.length) | 0)]); } }
    }
  }
  function beat(k) {
    const pa = PA(), P = CBZ.player; setState(k, "beat", "hands"); k.hp0 = P ? P.hp : 0; k.look = []; k.runT = k.loneT = 0; k.bx = P ? P.pos.x : 0; k.bz = P ? P.pos.z : 0;
    if (P && (P._propSeat || P._propBed) && CBZ.propStand) CBZ.propStand(P, { instant: true });      // dragged up off it
    for (let i = 0; i < k.men.length; i++) {
      const p = k.men[i]; if (!alive(p)) continue;
      loose(p); legs(p, true); p.rage = pa; p.state = "fight"; p.alarmed = Math.max(p.alarmed || 0, 6); p.snitch = 0;
      if (pa) p.target.set(pa.pos.x, 0, pa.pos.z);
      p._nightFar = 0;
    }
    const up = P ? k.men.filter(alive) : [];
    if (up.length > 2) { let far = null, fd = -1; for (const p of up) { const d = hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z); if (p !== k.lead && d > fd) { fd = d; far = p; } } if (far) { far.rage = null; far._nightHp = far.hp; k.look.push(far); } }
    if (CBZ.cityNpcOffense && k.lead) CBZ.cityNpcOffense(k.lead, 14, "assault");
    seenBy(k, 45, "assault");
  }
  // whoever can see it, by the light there is, does what he would do: runs, films,
  // steps in, calls it in (city/brain_city.js). A call brings an officer, and an
  // officer ends it
  function seenBy(k, sev, what) { const P = CBZ.player; if (CBZ.cityTagWitnesses && k.lead && P) { try { CBZ.cityTagWitnesses(P.pos.x, P.pos.z, sev, what, k.lead); } catch (e) {} } }
  /* SOMEBODY HEARS IT. A beating makes noise, and in a street with windows one of
     them opens: a shout from up there, and most of the time a call. The police
     come late, as they do. A crew with no stomach for it goes at the shout; a
     hard one hurries. In the worst quarters half the windows stay shut. */
  const SHOUT = ["Hey! Leave him alone!", "I'm calling the police!", "What's going on down there?", "Get away from him!"], UP = {};
  function shout(k, P, A) {
    k.shouted = true;
    if (hash(62) < (roughAt(A, P.pos.x, P.pos.z) >= 0.9 ? 0.5 : 0.12)) return;
    const y = (P.pos.y || 0) + 4.6; let best = null;
    if (CBZ.rayColliders) for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + 0.2, h = CBZ.rayColliders(P.pos.x, y, P.pos.z, Math.sin(a), 0, Math.cos(a), 26, UP);
      if (h && UP.t > 3 && (!best || UP.t < best.t)) best = { t: UP.t, x: P.pos.x + Math.sin(a) * (UP.t - 0.3), y: y, z: P.pos.z + Math.cos(a) * (UP.t - 0.3) };
    }
    if (!best) return;                                    // no walls that high about: nobody lives here
    k.voice = best; k.voiceT = k.t;
    if (CBZ.speech && CBZ.speech.say) { try { CBZ.speech.say(best, SHOUT[Math.min(SHOUT.length - 1, (hash(63) * SHOUT.length) | 0)], { force: true, ear: 60, headY: 0 }); } catch (e) {} }
    if (hash(64) < 0.75) k.callAt = k.t + 4 + 4 * hash(65);
    count.shouts = (count.shouts || 0) + 1;
  }
  function scatter(k, P) {
    if (k.crew && toCar(k)) return;
    for (let i = 0; i < k.men.length; i++) {
      const p = k.men[i]; if (!alive(p)) continue;
      if (p._ladder && CBZ.cityLadder) CBZ.cityLadder.cancel(p);
      loose(p); legs(p, true); p.rage = null; p.poseAimBack = false; p._mugFleeT = 6; p.snitch = Math.min(p.snitch || 0, 0.1); p.reactCD = 20;
      if (CBZ.cityFleeFrom) CBZ.cityFleeFrom(p, P.pos.x, P.pos.z); else p.state = "flee";
    }
  }
  // you are down. They stop, one goes through your pockets, and they are gone
  function empty(k, P) {
    const lead = talker(k), got = rules.take(g.cash | 0, true);
    for (const p of k.men) if (alive(p)) { p.rage = null; p.controlled = true; p._navOk = true; hold(p, P.pos.x, P.pos.z); }
    if (lead) { go(lead, P.pos.x + 0.6, P.pos.z, 0); if (got > 0 && CBZ.city) { CBZ.city.addCash(-got); lead.cash = (lead.cash || 0) + got; k.loot = got; if (CBZ.sfx) CBZ.sfx("coin"); } if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(lead, 22, "robbery"); seenBy(k, 60, "robbery"); }
    P.hp = Math.max(1, Math.min(P.hp, Math.round((P.maxHp || 200) * 0.3)));
    if (CBZ.vitals) { if (CBZ.vitals.fall) CBZ.vitals.fall(P, 6.4); if (CBZ.vitals.ko && CBZ.vitals.state(P) !== "dead") CBZ.vitals.ko(P, 6); }     // (a bad leg for a minute; and you stay down)
    count.beaten++; lastCash = g.cash | 0; coolT = 420 + 200 * hash(7);
  }
  function comeRound(k, P, A) {
    fade(function () {
      if (P.dead) return;
      if (!guest() && CBZ.advanceClock) CBZ.advanceClock((40 + 25 * hash(8)) / (24 * 60));
      // they are long gone: whoever has it is about, somewhere dark
      for (const p of k.men) if (alive(p) && darkSpot(A, P.pos.x, P.pos.z, P.pos.y || 0, 70, 130, 10, null)) set(p, SPOT.x, SPOT.z, A);
      done(k); bankWord("They took what you had on you.");
    }, 900);
  }
  // what is in the bank (city/bank.js g.cityBank) nobody in the street can take:
  // said once, when it has just been learned the hard way
  let bankTold = false;
  function bankWord(first) {
    if (!CBZ.city || !CBZ.city.note) return;
    CBZ.city.note(bankTold ? first : first + ((g.cityBank || 0) > 0 ? " What is in the bank is still there." : " A bank would have kept it."), bankTold ? 2.4 : 4);
    bankTold = true;
  }
  // they get in and drive: to the block, and with the money to the man it goes to. You can go after them
  function toCar(k) { for (const p of k.men) if (p._ladder && CBZ.cityLadder) CBZ.cityLadder.cancel(p); k.men.forEach(letGo); const ok = CBZ.gangBlood.away(k); k.men = []; k.lead = null; return ok; }
  function done(k) { if (k.crew) toCar(k); k.men.forEach(letGo); setState(k, "done", k.why); if (pack === k) pack = null; }
  function fade(cb, ms) { if (CBZ.hmFade) CBZ.hmFade(cb, ms); else cb(); }
  function guest() { return !!(CBZ.net && CBZ.net.active && CBZ.net.guest && CBZ.net.guest()); }

  // his beam on a man, or him looking straight at them
  function lampedBy(P, p) {
    const F = CBZ.playerFlashlight && CBZ.playerFlashlight.beam, NS = CBZ.nightSight;
    return !!(F && F.on && F.kind !== "car" && NS && NS.inBeam && hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z) < 20 && NS.inBeam(F, p.pos.x, p.pos.z, (p.pos.y || 0) + 1.2));
  }
  function facing(P, p) {
    const yaw = CBZ.cam ? CBZ.cam.yaw : 0, dx = p.pos.x - P.pos.x, dz = p.pos.z - P.pos.z, d = hyp(dx, dz) || 1;
    return d < 26 && (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d > 0.86;
  }
  /* A GUN GOING OFF ABOUT HERE: what these men have just heard (systems/brain.js
     memory; every shot in the city goes there by city/law.js cityGunshot and
     peds.js cityPanic). Not one of their own, and not merely people running:
     the people who run are mostly running from them. */
  function gunfire(k) {
    const B = CBZ.brain; if (!B || !B.memory || !B.memory.heard) return false;
    const now = B.now ? B.now() : 0;
    for (const p of k.men) { if (!alive(p)) continue; const h = B.memory.heard(p); if (h && (h.kind === "gunshot" || h.kind === "explosion") && now - h.t < 3 && h.d < (h.kind === "explosion" ? 120 : 55) && !k.men.includes(h.source)) { const s = h.source; count.heard = h.kind + ", " + Math.round(h.d) + " m off, " + (!s ? "nobody" : s.isPlayer || s === PA() ? "the player" : (s.name || s.kind || "?") + (s.kind ? " (" + s.kind + ")" : "")); return true; } }
    return false;
  }
  function run(k, P, A, dt, sense) {
    k.t += dt;
    const lead = talker(k);
    if (!lead) { done(k); return; }
    if (sense) {
      S.n = k.men.length; S.down = k.men.length - k.men.filter(alive).length; S.hard = k.hard; S.t = k.t;
      S.d = 99; for (const p of k.men) if (alive(p)) S.d = Math.min(S.d, hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z));
      const v = P._nVx != null ? hyp(P._nVx, P._nVz) || 1 : 1;
      S.front = pace(P) > 0.8 && P._nVx != null && ((lead.pos.x - P.pos.x) * P._nVx + (lead.pos.z - P.pos.z) * P._nVz) / v > 0.25 * S.d;
      S.fast = pace(P) > 3;
      S.seen = false; for (const p of k.men) if (alive(p) && sees(p, P)) { S.seen = true; break; }
      k.lostT = S.seen ? 0 : (k.lostT || 0) + sense; S.lostT = k.lostT;
      if (S.seen || k.lx == null) { k.lx = P.pos.x; k.lz = P.pos.z; }       // where they last had you: that is where they go
      k.litT = S.lit > LIT ? (k.litT || 0) + sense : 0; S.litT = k.litT;
      k.lowT = S.score < 0.36 ? (k.lowT || 0) + sense : 0; S.lowT = k.lowT;
      k.offT = S.off ? (k.offT || 0) + sense : 0; S.offT = k.offT;
      k.lampT = k.men.some((p) => alive(p) && lampedBy(P, p)) ? (k.lampT || 0) + sense : 0; S.lamped = k.lampT;
      S.shots = gunfire(k);
      k.boltT = k.state === "beat" && !k.men.some((p) => alive(p) && p.state !== "flee" && !k.look.includes(p)) ? (k.boltT || 0) + sense : 0; S.bolted = k.boltT; S.shout = k.voice ? k.t - k.voiceT : 0;
      /* BEATEN: out cold, on the floor, or as good as there by their hands: a
         third of all he has for a pair after a quick wallet, half for men who
         mean it. (In the city two of them landed 5 hp a second between them: to
         three quarters it took half a minute, and a window opens after five.) */
      const V = CBZ.vitals; S.beaten = !!((V && V.state && (V.state(P) === "ko" || V.state(P) === "down")) || (k.state === "beat" && (P._phys && P._phys.down > 0.5 || P.hp <= 0.28 * (P.maxHp || 200) && (k.hp0 || 0) - P.hp >= 10 || (k.hp0 || 0) - P.hp >= (k.hard ? 0.5 : 0.3) * (P.maxHp || 200))));
      const to = P.dead ? ["scatter", "dead"] : rules.next(k.state, S);
      if (to) {
        if (to[0] === "done") { if (k.state === "lurk" || k.state === "prowl") coolT = Math.max(coolT, 40 + 50 * hash(10)); done(k); return; }
        if (to[0] === "scene") { if (!openScene(k)) { setState(k, "scatter", "no words for it"); scatter(k, P); } }
        else if (to[0] === "take") { empty(k, P); setState(k, "take", to[1]); }
        else { setState(k, to[0], to[1]); if (to[0] === "scatter") scatter(k, P); else if (to[0] === "follow" && CBZ.citySay && S.d < 28) CBZ.citySay(k.men.find((p) => alive(p) && p !== lead) || lead, QUIET[Math.min(QUIET.length - 1, (hash(61) * QUIET.length) | 0)]); }
      }
    }
    if (k.state === "beat") {
      lookouts(k, P, dt);
      if (!k.shouted && k.t > 2.2 + 2.6 * k.nerve) shout(k, P, A);
      if (k.callAt && k.t > k.callAt) { k.callAt = 0; k.called = true; count.calls = (count.calls || 0) + 1; if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(lead, 30, "assault"); if (CBZ.cityPoliceCall) CBZ.cityPoliceCall({ x: P.pos.x, z: P.pos.z, ped: lead, lot: null, last: () => (lead.pos ? { x: lead.pos.x, z: lead.pos.z } : null) }); }      // (somebody comes: city/police.js)
    }
    const st = k.state, sight = S.seen || k.lx == null || st === "scene" || st === "take", px = sight ? P.pos.x : k.lx, pz = sight ? P.pos.z : k.lz;
    if (st === "gather") {
      let there = 0;
      for (let i = 0; i < k.men.length; i++) { const p = k.men[i], a = i * 2.1, x = k.x + Math.sin(a) * 0.9, z = k.z + Math.cos(a) * 0.9; if (hyp(p.pos.x - x, p.pos.z - z) < 1) { hold(p, k.x, k.z); there++; } else go(p, x, z, 1); }
      if (there === k.men.length || k.t > 30) setState(k, "lurk", "waiting");
    } else if (st === "lurk") {
      // three men with nothing to say to each other; one of them watches the way you will come
      /* He is coming down this street: they step out of the gap onto it, ahead of him, and stand there by the wall.
         He sees three men under a lamp from as far as he looks, and can turn round, cross over, or go on. */
      const out = k.way && S.d < 70 && hyp(k.way.x - k.x, k.way.z - k.z) < 42;
      for (let i = 0; i < k.men.length; i++) { const p = k.men[i], a = i * 2.1; if (out && hyp(p.pos.x - k.way.x - Math.sin(a) * 1.1, p.pos.z - k.way.z - Math.cos(a) * 1.1) > 1) go(p, k.way.x + Math.sin(a) * 1.1, k.way.z + Math.cos(a) * 1.1, 1); else hold(p, i ? k.x : px, i ? k.z : pz); }
      // a lighter, in the black between two houses: that is all you get
      if (!k.lit && S.d < 34 && S.d > 7) { k.lit = true; if (CBZ.sfxAt) CBZ.sfxAt("switch", lead.pos.x, lead.pos.z, { volume: 0.5 }); }
    } else if (st === "prowl") {
      // round the block to where he was a moment ago, side by side, at nobody's pace
      if (!((k.askT = (k.askT || 0) - dt) > 0)) { k.askT = 5; k.qx = P.pos.x; k.qz = P.pos.z; }
      for (let i = 0; i < k.men.length; i++) { const p = k.men[i]; if (alive(p)) go(p, k.qx + (i - 1) * 1.1, k.qz + (i % 2) * 1.1, 1); }
    } else if (st === "follow") {
      // along behind you, at a distance that could be nothing. You turn round:
      // they have stopped to light a cigarette. You go on: so do they
      const f = P._nVx != null ? hyp(P._nVx, P._nVz) || 1 : 1, bx = P._nVx != null ? -P._nVx / f : 0, bz = P._nVx != null ? -P._nVz / f : 1;
      if (facing(P, lead)) k.freezeT = 1.6; else k.freezeT = Math.max(0, (k.freezeT || 0) - dt);
      for (let i = 0; i < k.men.length; i++) {
        const p = k.men[i]; if (!alive(p)) continue;
        const d = hyp(p.pos.x - px, p.pos.z - pz), back = 8.5 + i * 1.3, sd = (i ? (i === 1 ? 1 : -1) : 0) * 1.2;
        if (k.freezeT > 0 && d < 22) { hold(p, p.pos.x + bz * 3, p.pos.z - bx * 3); continue; }
        if (d < back - 1.5 && pace(P) < 0.5) { hold(p, px, pz); continue; }
        go(p, px + bx * back + bz * sd, pz + bz * back - bx * sd, d > 15 ? 2 : d > back + 1.5 ? 1 : 0);
      }
      stepT -= dt;
      if (stepT <= 0 && lead.speed > 0.4 && S.d < 18) { stepT = 0.46; if (CBZ.sfxAt) CBZ.sfxAt("step", lead.pos.x, lead.pos.z, { volume: 0.55 }); }
    } else if (st === "close") {
      // not at where you are but at where you will be when they get there
      const q = sight && P._nVx != null && pace(P) > 0.8 ? Math.min(1.3, S.d / 7) : 0, ax = px + (q ? P._nVx * q : 0), az = pz + (q ? P._nVz * q : 0);
      for (let i = 0; i < k.men.length; i++) {
        const p = k.men[i]; if (!alive(p)) continue;
        if (!i || p === lead) { go(p, ax, az, 2); continue; }
        ring(k, p, i, ax, az, 2);
      }
      stepT -= dt; if (stepT <= 0) { stepT = 0.28; if (CBZ.sfxAt) CBZ.sfxAt("step", lead.pos.x, lead.pos.z, { volume: 0.7 }); }
    } else if (st === "scene") {
      // the others stand where you would run
      for (let i = 0; i < k.men.length; i++) { const p = k.men[i]; if (alive(p) && p !== lead && !p.rage) ring(k, p, i, px, pz, 1); }
      if (!lead._ladder) { setState(k, "scatter", broke(k.asked || lead)); scatter(k, P); }
    } else if (st === "take") {
      // they have it and go; you lie there and see them go, and then nothing for a while
      if (k.t > 1.9 && !k.left) { k.left = true; scatter(k, P); }
      if (k.t > 4.4 && !k.round) { k.round = true; comeRound(k, P, A); }
      if (k.t > 12 && pack === k) done(k);
    } else if (st === "lost") {
      // they come up to where you were, and look about
      if (!k.at) k.at = { x: k.lx, z: k.lz };
      for (let i = 0; i < k.men.length; i++) { const p = k.men[i], a = i * 2.4; if (!alive(p)) continue; if (hyp(p.pos.x - k.at.x, p.pos.z - k.at.z) < 3 + i) hold(p, k.at.x + Math.sin(k.t + a) * 5, k.at.z + Math.cos(k.t + a) * 5); else go(p, k.at.x + Math.sin(a) * 2, k.at.z + Math.cos(a) * 2, 0); }
      if (S.seen && S.d < 9 && k.t > 1 && S.score >= 0.5 && !S.gun) { k.at = null; setState(k, "close", "there he is"); }
      else if (k.t > 8) { k.at = null; done(k); coolT = Math.max(coolT, 90); }
    } else if (st === "scatter") {
      if (!k.ran) { k.ran = true; coolT = Math.max(coolT, 160 + 120 * hash(9)); if (!k.men.some((p) => alive(p) && p.state === "flee")) scatter(k, P); }
      if (k.t > 11) done(k);
    }
  }
  // round behind you and to the sides, a man's length off
  function ring(k, p, i, px, pz, pace) {
    const lead = k.lead, a = Math.atan2(lead.pos.x - px, lead.pos.z - pz) + (i === 1 ? 2.2 : -2.2) * k.side, x = px + Math.sin(a) * 1.9, z = pz + Math.cos(a) * 1.9;
    if (hyp(p.pos.x - x, p.pos.z - z) < 0.5) hold(p, px, pz); else go(p, x, z, pace);
  }

  /* ================================================================ THE HOMELESS MAN */
  const OPEN = ["You got a light?", "I know you.", "You dropped something.", "Cold one tonight."];
  let beg = null, begT = 20;
  function vagrantOk(p) { return p && p.vagrant && !p.dead && !(p.ko > 0) && !p._parked && !p.inCar && !p._nightJob && !p.controlled && !p.rage && !p.surrender && !p._ladder && !p._scene && !p._bumHunt; }
  function approach(P) {
    if (CBZ.cityEar && CBZ.cityEar.who()) return;
    const L = CBZ.cityPeds || []; let best = null, bd = 24;
    for (let i = 0; i < L.length; i++) { const p = L[i]; if (!vagrantOk(p) || p._nightDone === nightNo()) continue; const d = hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z); if (d < bd && d > 6 && (d < 16 || sees(p, P)) && !(CBZ.wallBetween && CBZ.wallBetween(p.pos.x, p.pos.z, P.pos.x, P.pos.z, (P.pos.y || 0) + 1.4))) { bd = d; best = p; } }
    if (!best) return;
    beg = { kind: "beggar", man: best, t: 0, at: 0, said: false, gave: false }; if (CBZ.cityEar) CBZ.cityEar.take(best, 25);
    hire(best, beg); best._nightDone = nightNo();
  }
  // what five dollars buy: he sits here all night and sees who else does
  function tip(p) {
    const k = pack, P = CBZ.player; if (took && took.man && !took.told) return tell(p);
    if (k && k.lead && (k.state === "lurk" || k.state === "prowl" || k.state === "follow") && !p._bumHunter) return (k.men.length > 2 ? "Three" : "Two") + " of them, " + compass(k.lead.pos.x - P.pos.x, k.lead.pos.z - P.pos.z) + " of here. Go the other way.";
    return "God bless you.";
  }
  const COMPASS = ["south", "southeast", "east", "northeast", "north", "northwest", "west", "southwest"];
  function compass(x, z) { return COMPASS[((Math.round(Math.atan2(x, z) / (Math.PI / 4)) % 8) + 8) % 8]; }
  function begEnd(why) { const b = beg; beg = null; if (!b) return; const p = b.man; letGo(p); if (p._beg) { p.target.set(p._beg.x, 0, p._beg.z); } begT = 70 + 70 * hash(21); count.why = "beggar: " + why; }
  function begRun(P, dt) {
    const p = beg.man, d = hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z);
    beg.t += dt;
    if (!alive(p) || P.dead || S.off || d > (beg.saw ? 50 : 32) || S.day && !beg.saw || beg.t > 60) { begEnd("gone"); return; }
    if (S.gun && d < 9) { begEnd("armed"); if (CBZ.cityFleeFrom) CBZ.cityFleeFrom(p, P.pos.x, P.pos.z); return; }
    if (!beg.said) {
      if (d > 1.9) { go(p, P.pos.x, P.pos.z, 0); return; }
      hold(p, P.pos.x, P.pos.z); beg.said = true; beg.at = 0;
      // by the man, not by what he is: the first words give nothing away
      const h = CBZ.hash01 ? CBZ.hash01(p._beg ? p._beg.x : p.pos.x, p._beg ? p._beg.z : p.pos.z, 91) : 0;
      if (beg.saw && p._nightOwes != null) { if (CBZ.citySay) CBZ.citySay(p, tell(p)); beg.gave = true; return; }
      if (CBZ.citySay) CBZ.citySay(p, beg.saw ? "I saw who that was. Five dollars." : OPEN[Math.min(OPEN.length - 1, (h * OPEN.length) | 0)]);
      return;
    }
    beg.at += dt; hold(p, P.pos.x, P.pos.z);
    if (beg.gave) { if (beg.at > (beg.saw ? 4 : 1.4)) begEnd("paid"); return; }
    if (beg.saw && beg.at > 14) { lose(); begEnd("he kept it to himself"); return; }
    if (beg.saw) return;
    if (beg.at > 1.7 && p._bumHunter) { begEnd("one of the others"); if (CBZ.cityBumProvoke) CBZ.cityBumProvoke(p); return; }     // systems/predator.js has him now
    if (beg.at > 6 || d > 5) { if (CBZ.citySay && d < 6) CBZ.citySay(p, "Yeah. Go on, then."); begEnd("harmless"); }
  }

  /* ================================================================ WHO STANDS WHERE
     The slow turn of the street at dusk and dawn, one body at a time, never one
     you can see. */
  /* THERE IS ONE NEAR ANY ALLEY. The city has fourteen homeless men, in two
     quarters of a map kilometres across, and a phone keeps the far ones out of
     the world: on a phone you could walk a whole night and meet nobody. So when
     you are among buildings at night and none is about, the nearest one nobody
     can see is in an alley (or under a bridge) near you, and if there is nobody
     to come, one is made, and goes with the morning. One in six is one of the
     others, the same share as the city's own (city/peds.js isHunterBum). */
  const ROUGH_COAT = [0x4a4438, 0x5a5244, 0x3e3a33, 0x6b5d4a];
  let homeT = 8;
  function rough1(A, x, z, other) {
    if (made.filter(function (q) { return q.vagrant; }).length >= 2 || !CBZ.npcLife || !CBZ.npcLife.spawnCity || !A.root) return null;
    const p = CBZ.npcLife.spawnCity("cityResident", { x: x, z: z, parent: A.root, rng: function () { return hash(51); } },
      { archetype: "vagrant", job: "panhandling", armed: false, bounty: 0, wealth: 0.03, cash: (hash(53) * 9) | 0, aggr: other ? 0.92 : 0.08 + 0.18 * hash(54), snitch: 0.02, outfit: ROUGH_COAT[(hash(55) * 4) | 0] });
    if (!p || p.child) return null;
    p.vagrant = true; p._role = "panhandler"; p.baseSpeed = 0.65 + 0.35 * hash(56); p._bumHunter = other; p._nightMade = true; made.push(p); return p;
  }
  function homeless(A, P) {
    if (S.off || S.child) return;
    const L = CBZ.cityPeds || [], want = CBZ.isMobileDevice ? 1 : 2; let n = 0, far = null, fd = 1e9;
    for (let i = 0; i < L.length; i++) {
      const p = L[i]; if (!p || !p.vagrant || p.dead || !p.pos) continue;
      const d = hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z);
      if (d < 75) { if (++n >= want) return; } else if (d > 110 && d < fd && vagrantOk(p) && hidden(p.pos.x, p.pos.z)) { fd = d; far = p; }
    }
    const head = pace(P) > 0.8 && P._nVx != null ? Math.atan2(P._nVx, P._nVz) : null;
    if (!darkSpot(A, P.pos.x, P.pos.z, P.pos.y || 0, 18, 58, 12, head, 1.6, wayOf(P, head, 26))) return;
    const x = SPOT.x, z = SPOT.z;
    if (!far) { far = rough1(A, x, z, hash(52) < 1 / 6); if (!far) return; count.homeless = (count.homeless || 0) + 1;
    } else if (!far._begDay) far._begDay = far._beg || { x: far.pos.x, z: far.pos.z };
    far._beg = { x: x, z: z }; set(far, x, z, A);
  }
  /* THE OTHER ONE. There is one man in the city who kills people he finds alone at night (city/peds.js serialKiller, the hunt
     itself systems/predator.js), and he lived wherever he lived, kilometres off: nobody ever met him. One night in six he is
     in your part of town. He comes only if there is nobody about. */
  let hunts = -1, killT = 20, omenN = -1, omenH = 0, omenSaid = false;
  const hourNow = function () { return CBZ.dayPhase ? CBZ.dayPhase() * 24 : 16; };                  // (hours since six in the morning: one count for a whole night)
  /* Never on the first night of a life, and never without a sign the evening before: the paper has it, and somebody he passes
     says it. Who was told goes home early, or keeps to where people are. */
  function killerNight() {
    const w = g.cityWorld, n = nightNo(); if (!w || !CBZ.citySerialKiller || !CBZ.predatorHunt) return false;
    if (w.night0 == null || w.night0 > n) w.night0 = n;
    if (!(n > w.night0) || !((CBZ.hash01 ? CBZ.hash01(n * 3.1, 7.7, 0x6b1) : 1) < 1 / 6)) return false;
    let k = null; try { k = CBZ.citySerialKiller(); } catch (e) { k = null; } return !!k && !k.dead && !k.restraint;                                   // (shot, or behind bars: there is nothing in the paper any more)
  }
  const OMEN = ["They found another one this morning. Nothing taken.", "Don't be out on your own tonight.", "You heard? In an alley. All alone."];
  function omen(P) {
    const h = hourNow(), n = nightNo(); if (h < 11.5 || h > 16.5 || !killerNight()) return;           // (half past five in the afternoon to half past ten at night)
    if (omenN !== n) {
      if (!CBZ.phoneNotify) return; omenN = n; omenH = h; omenSaid = false; const w = g.cityWorld, c = w.alleyDead = (w.alleyDead | 0) + 1;
      try { CBZ.phoneNotify({ app: "news", from: "City Desk", text: "A man was found dead in an alley this morning. Nothing was taken. He is the " + (["", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"][c] || "latest of many") + ". Police say: after dark, do not walk alone.", priority: 1 }); } catch (e) { omenN = -1; }
      return;
    }
    if (omenSaid || P.driving || P.dead || !CBZ.speech || !CBZ.speech.say) return;
    for (const p of CBZ.cityPeds || []) {
      if (!p || p.dead || !p.pos || p.child || p.rage || p.ko > 0 || p.inCar || p._killer || p._nightJob || p.state === "flee" || p.state === "fight" || hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z) > 6.5 || Math.abs((p.pos.y || 0) - (P.pos.y || 0)) > 1.6) continue;
      try { omenSaid = !!CBZ.speech.say(p, OMEN[n % OMEN.length], { secs: 3 }); } catch (e) { omenSaid = true; } return;
    }
  }
  function killer(A, P) {
    if (hunts === nightNo() || omenN !== nightNo() || !(hourNow() > Math.max(omenH + 1.5, 16)) || S.off || S.child || pack || beg || !(S.crowd < 2) || S.cop < 60) return;
    let p = null; try { p = CBZ.citySerialKiller(); } catch (e) { p = null; }
    if (!p || p.dead || p.controlled || p._nightJob || p.inCar || p.ko > 0 || !p.pos || hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z) < 70 || !hidden(p.pos.x, p.pos.z)) return;
    if (!darkSpot(A, P.pos.x, P.pos.z, P.pos.y || 0, 30, 60, 10, null)) return;
    hunts = nightNo(); if (p.enterT > 0) p.enterT = 0; set(p, SPOT.x, SPOT.z, A); count.killer = (count.killer || 0) + 1;
  }
  let turnT = 0, turnI = 0, dial = null, cornerT = 0;
  function turn(A, P, night) {
    omen(P);
    // the night watch. (city/police.js reads the two numbers live; the extra
    // men of the day shift go off as you lose sight of them)
    const C = CBZ.CITY;
    if (C && night && !dial) { dial = { cops: C.ambientCops, cars: C.patrolCars }; C.ambientCops = Math.min(3, C.ambientCops || 0); C.patrolCars = Math.min(2, C.patrolCars == null ? 4 : C.patrolCars); }
    else if (C && !night && dial) { C.ambientCops = dial.cops; C.patrolCars = dial.cars; dial = null; }
    if (night && dial && CBZ.cityDismissCop && !(g.wanted | 0)) {
      const cops = CBZ.cityCops || []; let amb = 0, far = null, fd = 60;
      for (let i = 0; i < cops.length; i++) { const c = cops[i]; if (!c || c.dead || !c.ambient) continue; amb++; if (c._post || c.inCar || c.gunstop || c._arresting || c._custodyJob || c.curTarget || c.npcTarget || c._mate && c._mate.gunstop) continue; const d = hyp(c.pos.x - P.pos.x, c.pos.z - P.pos.z); if (d > fd && hidden(c.pos.x, c.pos.z)) { fd = d; far = c; } }
      if (amb > C.ambientCops && far) CBZ.cityDismissCop(far);
    }
    retire();
    // the homeless: off the pavement and into the alley, back to it in the morning
    const L = CBZ.cityPeds || [];
    for (let s = 0; s < 40 && L.length; s++) {
      const p = L[turnI = (turnI + 1) % L.length];
      if (!vagrantOk(p) || !p._beg || !hidden(p.pos.x, p.pos.z)) continue;
      if (night && p._bumHunter == null && CFG.CITY_BUM_PREDATOR !== false) continue;     // (peds.js decides who he is by where he begs: not before it has)
      if (night && !p._begDay) {
        if (!darkSpot(A, p._beg.x, p._beg.z, p.pos.y || 0, 4, 42, 8, null)) continue;
        p._begDay = p._beg; p._beg = { x: SPOT.x, z: SPOT.z }; set(p, SPOT.x, SPOT.z, A); break;
      }
      if (!night && p._begDay) { p._beg = p._begDay; p._begDay = null; p.target.set(p._beg.x, 0, p._beg.z); break; }
    }
  }
  /* A CREW ON ITS CORNER: three or four of them at one end of a lot they hold,
     the best lit one, so you see them from down the street and can go round. */
  const posted = [];
  function corners(P, night) {
    if (!night) { while (posted.length) unpost(posted.pop()); return; }
    for (let i = posted.length - 1; i >= 0; i--) { const m = posted[i]; if (m.dead || m._op || !m._nightCorner || hyp(m._nightCorner.x - P.pos.x, m._nightCorner.z - P.pos.z) > 170) { posted.splice(i, 1); unpost(m); } }
    if (posted.length >= 8 || !CBZ.cityGangOpSpots) return;
    const G = CBZ.cityGangs || []; let gang = null, gd = 130;
    for (let i = 0; i < G.length; i++) {
      const q = G[i]; if (!q || q.isPlayer || q.absorbed || !q.turf || !q.members || posted.some((m) => m.gang === q.id)) continue;
      for (let j = 0; j < q.turf.length; j++) { const d = hyp(q.turf[j].cx - P.pos.x, q.turf[j].cz - P.pos.z); if (d < gd) { gd = d; gang = q; } }
    }
    if (!gang) return;
    const spots = CBZ.cityGangOpSpots(gang.id) || []; let at = null, bl = -1;
    for (let i = 0; i < spots.length; i++) { const q = spots[i], d = hyp(q.x - P.pos.x, q.z - P.pos.z); if (d > 140) continue; if (i % 5 === 4) continue; const v = lightAt(q.x, q.z) - d * 0.001; if (v > bl) { bl = v; at = q; } }
    if (!at) return;
    let n = 0;
    for (let i = 0; i < gang.members.length && n < 4; i++) {
      const m = gang.members[i];
      if (!m || m.dead || m.ko > 0 || m._op || m.isBoss || m.rank === "boss" || m.rage || m.raidGang || m.controlled || m.inCar || m.child || m._nightCorner || m.isFamily) continue;
      const a = 0.8 + n * 1.55; m._nightHome = m.guard; m._nightCorner = at; m.guard = { x: at.x + Math.sin(a) * 1.3, z: at.z + Math.cos(a) * 1.3 };
      m.path = null; m.pause = 0; if (m.state === "idle") m.state = "walk"; if (m.target) m.target.set(m.guard.x, 0, m.guard.z);
      posted.push(m); n++;
    }
  }
  /* THEIR CORNER, AFTER DARK. Come right up to it and one of them tells you to go
     round (the turf ladder, once a night from each crew); go, and that is all it
     was. Stay, and the corner is on you. Not to a friend of the crew, nor to a
     man with a name of his own. */
  function toll(P) {
    if (S.off || S.child || P.dead || S.level >= 60 || busy()) return;
    for (let i = 0; i < posted.length; i++) {
      const m = posted[i]; if (!alive(m) || m.rage || m._ladder || hyp(m.pos.x - P.pos.x, m.pos.z - P.pos.z) > 6) continue;
      const q = CBZ.cityGangById ? CBZ.cityGangById(m.gang) : null; if (!q || q.isPlayer || q.playerFriendly || q._tollNight === nightNo()) continue;
      q._tollNight = nightNo(); const at = m._nightCorner;
      if (CBZ.cityLadder) CBZ.cityLadder.begin(m, "turf", {
        hold: true, patience: [6, 5, 3], leaveR: 0, lines: { demand: ["This corner's taken. Go round."], warn: ["I said go round."], show: ["You got about two seconds."] },
        inside: function () { return hyp(at.x - P.pos.x, at.z - P.pos.z) < 8; },
        onAct: function () { const pa = PA(); for (const o of posted) if (o.gang === m.gang && alive(o)) { o.rage = pa; o.state = "fight"; } return true; },
      });
      return;
    }
  }
  function unpost(m) { if (!m || !m._nightCorner) return; m.guard = m._nightHome; m._nightHome = null; m._nightCorner = null; m.path = null; m.pause = 0; if (!m.dead && m.guard && m.target) m.target.set(m.guard.x, 0, m.guard.z); }

  /* ================================================================ SLEEP */
  /* who would come to your door: a man you robbed who has the nerve to ask for
     it back (city/ladder.js keeps that list), else the crew that wants you */
  function hunters() {
    const out = [], L = CBZ.cityPeds || [], owed = CBZ.cityLadder && CBZ.cityLadder.owed ? CBZ.cityLadder.owed() : [];
    for (let i = 0; i < owed.length && !out.length; i++) { const p = L.find((q) => q && !q.dead && q.name === owed[i].name && !q.child && !q.controlled && !q.inCar); if (p && (p.aggr || 0) >= 0.45) out.push(p); }
    if (out.length) return out;
    const G = CBZ.cityGangs || [];
    for (let i = 0; i < G.length; i++) {
      const q = G[i]; if (!q || q.isPlayer || q.playerFriendly || q.absorbed || !((q.hostility || 0) >= 2)) continue;
      for (let j = 0; j < (q.members || []).length && out.length < 3; j++) { const m = q.members[j]; if (m && !m.dead && !(m.ko > 0) && !m.child && !m.isFamily && !m.inCar && !m.controlled && m.rank !== "boss" && !m.isBoss) out.push(m); }
      if (out.length >= 2) return out; out.length = 0;
    }
    return out;
  }
  let woke = -1;                                            // the night somebody last woke you in
  function doorOf(lot) { const d = lot && lot.building && lot.building.door; return d && isFinite(d.x) ? d : null; }
  /* THE ONE QUESTION: what happens tonight where you lie down. Asked before the
     clock moves; the caller skips to `phase` (null: to morning) and then calls
     after(). null: nothing to say (another mode, a child, a friend's game). */
  function sleep(where) {
    const A = city(), P = CBZ.player;
    askedT = CBZ.now || 0;                                  // (whatever the clock does next, it was asked here)
    if (!A || !P || CFG.NIGHT_STREET === false || guest() || childPlayer(P)) return null;
    const x = where.x == null ? P.pos.x : where.x, z = where.z == null ? P.pos.z : where.z, d = nightNo();
    const H = CBZ.hash01 || function () { return 0.99; };
    const who = hunters();
    const room = where.kind === "motel" && CBZ.cityLodgingRoom ? CBZ.cityLodgingRoom() : null;
    const next = room && room.lot === where.lot && CBZ.cityMotelNight ? CBZ.cityMotelNight.noise(where.lot) : null;       // who is behind the wall tonight
    const r = rules.night({ next: next, car: !!(room && room.lot === where.lot && CBZ.cityLodgingCarFront && CBZ.cityLodgingCarFront()), kind: where.kind, grade: room && room.lot === where.lot ? room.grade : null, hunted: who.length > 0 && !!doorOf(where.lot), lit: lampOnly(x, z), rough: roughAt(A, x, z), cash: g.cash | 0, roll: H(Math.round(x) + d * 3.1, Math.round(z) - d * 1.7, 401), roll2: H(Math.round(z) + d * 2.3, Math.round(x) + d * 5.9, 402) });
    // ONCE A NIGHT. (Woken at half past two and back in bed, the same night was asked again: half past two had gone, so he slept a
    // whole day to the next one and was woken to the same thing.) And not at an hour that has gone when he lies down.
    if (woke === d) { if (r.event === "door" || r.event === "window" || r.event === "hands") r.event = null; }
    else { const h = CBZ.dayPhase ? (CBZ.dayPhase() * 24 + 6) % 24 : 22, n = function (q) { return (q + 6) % 24; }; if (h >= 18 || h < 6) { if (n(r.hour) < n(h) + 0.3) r.hour = (h + 0.7) % 24; if (n(r.hour) > 11.6) { if (r.event === "door" || r.event === "window" || r.event === "hands") r.event = null; woke = d; } } }
    // a motel room: somebody may come to that very door (city/motelcaller.js)
    const flat = where.kind === "own" && CBZ.cityHomeDoor ? CBZ.cityHomeDoor.room(where.lot) : null;                          // (or to your own flat's, city/homedoor.js)
    const caller = woke !== d && CBZ.cityMotelCaller && (flat || room && room.lot === where.lot) ? CBZ.cityMotelCaller.plan(flat || room, r) : null;
    const out = { event: r.event, phase: null, tired: r.tired, note: null, broken: false, after: null };
    if (caller) {
      woke = d; out.event = caller.kind; out.phase = (((r.hour - 6) / 24) % 1 + 1) % 1; out.broken = true; out.tired = Math.max(r.tired, Math.min(60, Math.round((g.tired || 0) * 0.6))); out.note = caller.note;
      out.after = function () { if (!CBZ.cityMotelCaller.start(caller, who) && r.event === "door") atDoor(who, where.lot, P, A, room, r.warned); };
      return out;
    }
    // (your own flat's wall is no thicker: the two next door, city/neighbours.js)
    if (!r.event && flat && CBZ.cityMotelNight) { const q = CBZ.cityMotelNight.noise(where.lot); if (q) { out.note = q; out.tired = Math.max(out.tired, 14); } }
    if (r.event === "rifled") {
      out.note = "Somebody has been through your pockets." + (bankTold ? "" : (g.cityBank || 0) > 0 ? " What is in the bank is still there." : " A bank would have kept it."); bankTold = true;
      out.after = function () { const lose = Math.round((g.cash | 0) * r.lose); if (lose > 0 && CBZ.city) CBZ.city.addCash(-lose); lastCash = g.cash | 0; count.rifled = (count.rifled || 0) + 1; lifted(A, P, lose); };
    } else if (r.event === "noise" || r.event === "tried") {
      // a cheap room: nobody wakes you to anything, it was just that kind of night
      out.poor = true;
      out.note = r.event === "tried" ? "The door is open. Some of your money is gone." : next || ["They fought next door till four.", "A television through the wall, all night.", "Somebody walked up and down till it was light.", "A baby cried two doors down till it was light."][Math.floor(hash(41) * 4) % 4];
      out.after = function () {
        if (r.event !== "tried") return;
        const lose = Math.round((g.cash | 0) * r.lose); if (lose > 0 && CBZ.city) CBZ.city.addCash(-lose); lastCash = g.cash | 0; count.rifled = (count.rifled || 0) + 1;
        if (room && room.door && !room.door.open && CBZ.cityUnitDoors) { try { CBZ.cityUnitDoors.setOpen(room.door, true, "body"); } catch (e) {} }
      };
    } else if (r.event) {
      // woken in the small hours: the night is not over and you have not slept it off
      woke = d;
      out.phase = (((r.hour - 6) / 24) % 1 + 1) % 1; out.broken = true; out.tired = Math.max(r.tired, Math.min(60, Math.round((g.tired || 0) * 0.6)));
      out.note = r.warned ? "The phone rings. It's the clerk: they are asking for your room." : r.event === "door" ? "Somebody is at the door." : r.event === "window" ? "Somebody is at the window." : "A hand is in your pocket.";
      out.after = function () { if (r.event === "door") atDoor(who, where.lot, P, A, room, r.warned); else ambush(P, A, r.event); };
    }
    return out;
  }
  /* WHO HAS IT. What went out of your pockets while you slept went into somebody's: a man who lives off the street, gone a
     street or two by the morning, with your money on him till the next night. Whoever begs here saw him. */
  let took = null;
  function lifted(A, P, n) {
    if (!(n > 0)) return; const k = { kind: "rifled", state: "gone" }, men = draft(A, P.pos.x, P.pos.z, 1, k, true), man = men[0]; if (!man) return;
    man.cash = (man.cash | 0) + n; if (darkSpot(A, P.pos.x, P.pos.z, P.pos.y || 0, 45, 110, 10, null)) set(man, SPOT.x, SPOT.z, A);
    hold(man);                                             // (he sleeps it off where he is: witness() keeps him there. Left to his own brain he was twice as far off when I was told "he's still there")
    took = { man: man, n: n, night: nightNo(), told: false, x: P.pos.x, z: P.pos.z };
    // two mornings in three somebody sits across the way who was not there when you lay down
    if (hash(71) > 0.66 || (CBZ.cityPeds || []).some(function (p) { return vagrantOk(p) && !p._bumHunter && hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z) < 30; })) return;
    let far = null, fd = 1e9; for (const p of CBZ.cityPeds || []) { if (!vagrantOk(p) || p._bumHunter) continue; const d = hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z); if (d < fd) { fd = d; far = p; } }
    for (let i = 0; i < 12; i++) {
      const a = hash(72) * Math.PI * 2, r = 10 + 14 * hash(73), x = P.pos.x + Math.sin(a) * r, z = P.pos.z + Math.cos(a) * r, y = groundY(A, x, z);
      if (Math.abs(y - (P.pos.y || 0)) > 1.5 || CBZ.wallBetween && CBZ.wallBetween(x, z, P.pos.x, P.pos.z, y + 1.4) || CBZ.roadSegmentAt && CBZ.roadSegmentAt(x, z, 0.4) || builtUp(A, x, z) < 0) continue;
      if (!far) far = rough1(A, x, z, false); if (!far) return;
      if (!far._begDay) far._begDay = far._beg || { x: far.pos.x, z: far.pos.z }; far._beg = { x: x, z: z }; set(far, x, z, A); return;
    }
  }
  function tell(p) {
    const m = took && took.man; if (!m || m.dead || (m.cash | 0) < took.n * 0.5) { lose(); return "I seen nothing."; }
    took.told = true; const P = CBZ.player, d = hyp(m.pos.x - P.pos.x, m.pos.z - P.pos.z);
    if (CBZ.fullMap && CBZ.fullMap.setWaypoint) { try { CBZ.fullMap.setWaypoint(m.pos.x, m.pos.z, "The man with your money"); } catch (e) {} }
    return "I saw him go through your coat. " + compass(m.pos.x - P.pos.x, m.pos.z - P.pos.z).replace(/^./, function (c) { return c.toUpperCase(); }) + ", " + Math.max(10, Math.round(d / 10) * 10) + " metres. He's still there.";
  }
  // in the morning, before you have gone far: a homeless man by the place looks at you. He says it for five dollars, or for the five you gave him
  let sawT = 0; function lose() { const m = took && took.man; took = null; if (m) letGo(m); }
  function witness(P, dt) {
    if (!took || (sawT -= dt) > 0) return; sawT = 1; if (alive(took.man) && !took.man.rage) hold(took.man);
    if (nightNo() - took.night > 1 || !took.man || took.man.dead || !took.told && hyp(P.pos.x - took.x, P.pos.z - took.z) > 60) { lose(); return; }
    if (took.told || beg || pack || S.off || busy() || CBZ.cityEar && CBZ.cityEar.who()) return; let best = null, bd = 34;
    for (const p of CBZ.cityPeds || []) { if (!vagrantOk(p) || p._bumHunter) continue; const d = hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z); if (d < bd) { bd = d; best = p; } }
    if (!best) return;
    beg = { kind: "beggar", man: best, t: 0, at: 0, said: false, gave: false, saw: true }; hire(best, beg);
  }
  // the light a place has of its own: the torch in your hand goes out when you sleep
  function lampOnly(x, z) { const B = CBZ.playerFlashlight && CBZ.playerFlashlight.beam, on = B && B.on; if (on) B.on = false; const v = lightAt(x, z); if (on) B.on = true; return v; }
  // round a sleeping man: they are there when you open your eyes
  function ambush(P, A, how) {
    if (pack) done(pack);
    const k = { state: "scene", t: 0, x: P.pos.x, z: P.pos.z, men: [], hard: hash(31) < 0.4, nerve: 0.45 + 0.45 * hash(32), take: 0, bluffed: false, why: how, lead: null, loot: 0, side: 1, asleep: true };
    pack = k; k.men = draft(A, P.pos.x, P.pos.z, hash(33) < 0.6 ? 2 : 3, k, true);      // (hours have passed with your eyes shut: anybody may be anywhere)
    if (!k.men.length) { pack = null; return; }
    k.lead = k.men[0]; const car = how === "window", h = P._vehicle ? P._vehicle.heading || 0 : 0;
    for (let i = 0; i < k.men.length; i++) {
      // a car: one at your door, one in front of the bonnet, one on the far side
      const a = car ? h + (i === 0 ? Math.PI / 2 : i === 1 ? 0.25 : -Math.PI / 2) : (P._propSeat ? P._propSeat.face || 0 : 0) + (i === 0 ? 0 : i === 1 ? 1.5 : -1.5), r = car ? (i === 1 ? 3.4 : 1.7) : i ? 1.7 : 0.95;
      set(k.men[i], P.pos.x + Math.sin(a) * r, P.pos.z + Math.cos(a) * r, A); hold(k.men[i], P.pos.x, P.pos.z);
    }
    const L = car ? Object.assign({}, LINES, { demand: ["Open the door.", "Out of the car."], warn: ["I'll put this window in."] }) : Object.assign({}, LINES, { demand: ["Stay down.", "Go back to sleep."] });
    if (!openScene(k, { lines: L, onAct: function () {
      if (P.driving) { if (!atTheDoor(k, P)) { setState(k, "scatter", "he drove off"); return true; } if (CBZ.cityExitVehicle) { try { CBZ.cityExitVehicle(); } catch (e) {} } }
      beat(k); return true;
    } })) done(k);
  }
  function atDoor(who, lot, P, A, room, warned) {
    let d = doorOf(lot); if (!d) return;
    // a motel's door is the office's: they are at yours, along the walk. If the clerk rang they are still at his desk, and you have the length of the walk.
    const mine = room && !warned && room.walk ? room : null; if (mine && mine.door) d = { x: mine.door.x, z: mine.door.z, nx: mine.nx, nz: mine.nz };
    // in front of it, on the street side. (A door is written a step inside its wall downtown and a step outside it in the
    // towns, its normal in or out: city/errand.js wayIn knows both. They stood in the doorway itself, half in the wall.)
    const W = CBZ.cityErrand && CBZ.cityErrand.wayIn ? CBZ.cityErrand.wayIn(lot) : null, at = mine ? mine.walk : W && W.out ? W.out : null;
    const b = lot.building, inn = at ? 1 : ((b.ox != null ? b.ox : lot.cx) - d.x) * (d.nx || 0) + ((b.oz != null ? b.oz : lot.cz) - d.z) * (d.nz || 0) < 0 ? -1 : 1;
    const nx = mine ? -mine.nx : at ? W.nx : (d.nx || 0) * inn, nz = mine ? -mine.nz : at ? W.nz : (d.nz != null ? d.nz : 1) * inn, bx = at ? at.x : d.x - nx * 3, bz = at ? at.z : d.z - nz * 3;
    for (let i = 0; i < who.length; i++) { const p = who[i]; if (!p || p.dead) continue; const s = (i - (who.length - 1) / 2) * 1.1; set(p, bx - nx * i * 0.4 + nz * s, bz - nz * i * 0.4 - nx * s, A); }
    if (CBZ.sfxAt) for (let i = 0; i < 3; i++) setTimeout(function () { CBZ.sfxAt("hit", d.x, d.z, { volume: 0.5 }); }, 250 + i * 260);
    const lead = who[0]; if (!lead) return;
    if (lead.gang) { for (const p of who) { p.rage = PA(); p.state = "fight"; } }
    else if (CBZ.cityLadder) CBZ.cityLadder.begin(lead, "rob", { take: rules.take(g.cash | 0, false), patience: [30, 6, 4], leaveR: 0, lines: { demand: ["Give it back."], warn: ["I know it was you."], show: ["Last chance."] } });
  }

  /* A NIGHT SLEPT SOMEWHERE ELSE (the hitman's motel room, a cell, a hospital
     bed keep their own clocks): hours that go by in one step are hours asleep. */
  let askedT = -1e9, lastH = null;
  function jumped() {
    // (off the one continuous clock. Day number times 24 plus the hour leaps a
    // whole day at six, and that wiped a sleepless night every morning)
    const h = CBZ.dayTime ? CBZ.dayTime() * 24 : 0, d = lastH == null ? 0 : h - lastH;
    lastH = h;
    if (d > 3.5 && d < 60 && (CBZ.now || 0) - askedT > 4000 && g.tired) g.tired = Math.max(0, g.tired - d * 14);
  }

  /* ROUGH: in your car, on a bench, on the ground. The same question, its own fade. */
  let sleeping = false;
  function rough(kind) {
    const P = CBZ.player, A = city(); if (!A || !P || P.dead || sleeping) return false;
    const plan = sleep({ kind: kind, x: P.pos.x, z: P.pos.z, lot: null });
    sleeping = true;
    fade(function () {
      sleeping = false; if (P.dead) return;
      if (!guest() && CBZ.advanceClock && CBZ.dayPhase) { const to = plan && plan.phase != null ? plan.phase : CFG.PROPS_MORNING_PHASE != null ? CFG.PROPS_MORNING_PHASE : 0.08; CBZ.advanceClock(((to - CBZ.dayPhase()) % 1 + 1) % 1 || 1); }
      g.tired = Math.min(g.tired || 0, plan ? plan.tired : 30);
      P.stamina = Math.max(P.stamina || 0, (P.maxStamina || 100) * 0.8);
      if (!plan || !plan.broken) { const cap = Math.round((P.maxHp || 200) * 0.6); if (P.hp < cap) P.hp = cap; }
      if (plan && plan.after) plan.after();
      const say = plan && plan.note ? plan.note : kind === "car" ? "Morning. Your neck hurts." : "Morning. Cold to the bone.";
      if (CBZ.city && CBZ.city.note) CBZ.city.note(say, 2.6);
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    }, 900);
    return true;
  }
  const canRough = function () { return CFG.NIGHT_STREET !== false && !pack && !sleeping && !(g.wanted | 0) && ((g.tired || 0) >= 50 || (nightOn() && (g.tired || 0) >= 30)); };
  // your hand goes to your belt (rules.bluff)
  function belt(k, p) {
    if (!k || k !== pack || k.state !== "scene" || k.bluffed) return;
    k.bluffed = true;
    const lead = p, works = rules.bluff({ gun: !!(CBZ.cityOwnsGun && CBZ.cityOwnsGun()), nerve: k.nerve, hard: k.hard, n: k.men.length, lit: S.lit, limp: !!(CBZ.vitals && CBZ.vitals.lame && CBZ.vitals.lame(CBZ.player) < 0.9) || S.limp, level: S.level });
    k.state = "answered"; if (CBZ.cityLadder) CBZ.cityLadder.cancel(lead);
    if (works) { count.bluffed++; if (CBZ.citySay) CBZ.citySay(lead, "He's got something. Leave it."); setState(k, "scatter", "bluffed"); scatter(k, CBZ.player); }
    else { if (CBZ.citySay) CBZ.citySay(lead, "You've got nothing there."); beat(k); }
  }
  // nothing in your pockets, and you show them that
  function pockets(k) {
    if (!k || k !== pack || k.state !== "scene") return; const lead = k.lead; k.state = "answered"; if (CBZ.cityLadder) CBZ.cityLadder.cancel(lead);
    if (k.hard && hash(91) < 0.5) { if (CBZ.citySay) CBZ.citySay(lead, "Out here with nothing? You wasted our night."); beat(k); return; }
    if (CBZ.citySay) CBZ.citySay(lead, "Not a cent. Leave him."); setState(k, "scatter", "nothing on him"); scatter(k, CBZ.player);
  }
  // what stands by the thumb beside the money (city/ladder.js answers)
  function replies(k) {
    if (k !== pack || k.state !== "scene") return []; const out = [];
    if ((g.cash | 0) < 1) out.push({ id: "night-pockets", label: "Show pockets", fn: function () { pockets(k); } });
    if (!k.bluffed && !S.gun) out.push({ id: "night-bluff", label: "Fake a gun", fn: function () { belt(k, k.lead); } });
    return out;
  }
  // whoever is owed an answer, or owes you one: the homeless man who has asked, the man who went through your coat
  function thumb() {
    const P = CBZ.player; if (!P || P.dead || P.driving || !P.pos) return null; const r = beg && beg.said && !beg.gave && beg.man, m = took && took.told && took.man;
    if (r && change.canShow(r) && hyp(r.pos.x - P.pos.x, r.pos.z - P.pos.z) < 4.5) return { name: "", set: [{ id: change.id, label: change.label(), fn: function () { change.onSelect(r); } }] };
    if (m && mine.canShow(m) && hyp(m.pos.x - P.pos.x, m.pos.z - P.pos.z) < 3.4) return { name: "", set: [{ id: mine.id, label: mine.label, fn: function () { mine.onSelect(m); } }] };
    return null;
  }
  let wired = false, change = null, mine = null;
  function wire() {
    const I = CBZ.interactions;
    if (wired || !I || !I.register || !I.registerZone) return;
    wired = true;
    I.register("ped", {
      id: "night-bluff", slot: "f", prio: 94, campaignSafe: true,
      canShow: function (p) { const k = p && p._nightJob; return !!(k && k === pack && k.state === "scene" && k.lead === p && !k.bluffed && !S.gun); },
      label: "Fake a gun",
      onSelect: function (p) {
        belt(p._nightJob, p);
      },
    });
    I.register("ped", change = {
      id: "night-change", slot: "e", prio: 92, campaignSafe: true,
      canShow: function (p) { return !!(beg && beg.man === p && beg.said && !beg.gave && (g.cash | 0) >= 5); },
      label: function () { return beg && beg.saw ? "Ask who, $5" : "Give $5"; },
      onSelect: function (p) { if (!beg || beg.man !== p) return; beg.gave = true; beg.at = 0; if (CBZ.city) CBZ.city.addCash(-5); p.cash = (p.cash || 0) + 5; lastCash = g.cash | 0; if (CBZ.sfx) CBZ.sfx("coin"); p._nightOwes = nightNo(); if (CBZ.citySay) CBZ.citySay(p, tip(p)); },
    });
    // the man who went through your coat, once you know him
    I.register("ped", mine = {
      id: "night-mine", slot: "e", prio: 93, campaignSafe: true,
      canShow: function (p) { return !!(took && took.told && took.man === p && !p.dead && !(p.ko > 0) && !p.rage && (p.cash | 0) > 0); },
      label: "Demand money",
      onSelect: function (p) {
        const n = Math.min(took.n, p.cash | 0), gun = !!(CBZ.cityHasGun && CBZ.cityHasGun()), nerve = (p.aggr || 0.5) * 0.7 + 0.45 * hash(81) + (p.armed ? 0.15 : 0); lose(); p.pause = 0; p.state = "walk";
        if (gun || nerve < 0.62 + 0.3 * clamp01(S.level / 80)) { p.cash = (p.cash | 0) - n; if (CBZ.city) CBZ.city.addCash(n); lastCash = g.cash | 0; if (CBZ.sfx) CBZ.sfx("coin"); if (CBZ.citySay) CBZ.citySay(p, "All right, all right. You were asleep. Here."); if (CBZ.cityFleeFrom) CBZ.cityFleeFrom(p, CBZ.player.pos.x, CBZ.player.pos.z); }
        else { if (CBZ.citySay) CBZ.citySay(p, "Prove it."); p.rage = PA(); p.state = "fight"; p.alarmed = Math.max(p.alarmed || 0, 6); }
      },
    });
    (CBZ.dockWords = CBZ.dockWords || []).push(thumb);
    const T = { x: 0, z: 0, y: 0, rough: "bench" };
    // seated outdoors, tired: the bench can be a bed. In a parked car too.
    I.registerZone({
      id: "zone-rough-sleep", thumb: true, kind: "roughsleep", prio: 7, driving: false,
      find: function (px, pz) { const s = CBZ.player && CBZ.player._propSeat; if (!s || !canRough() || S.indoors || !/bench|park|patio|waiting|pew|stool|chair|couch/.test(s.kind || "")) return null; T.x = px; T.z = pz; T.rough = "bench"; return T; },
      options: [{ id: "rough-sleep", slot: "e", campaignSafe: true, label: "Sleep here", onSelect: function () { rough("bench"); } }],
    });
    // no bed, no bench, and your legs are going: a doorway, a wall at your back
    I.registerZone({
      id: "zone-ground-sleep", thumb: "last", kind: "roughsleep", prio: 3, driving: false,
      find: function (px, pz) { const P = CBZ.player; if (!P || P._propSeat || P._propBed || (g.tired || 0) < 70 || stillT < 2.5 || !nightOn() || S.off || S.crowd > 1 || !canRough()) return null; const A = city(); if (!A || !(builtUp(A, px, pz) > 0)) return null; T.x = px; T.z = pz; T.rough = "ground"; return T; },
      options: [{ id: "ground-sleep", slot: "e", campaignSafe: true, label: "Lie down here", onSelect: function () { rough("ground"); } }],
    });
    I.registerZone({
      id: "zone-car-sleep", thumb: "seat", kind: "carsleep", prio: 6, driving: true,
      find: function (px, pz) { const P = CBZ.player, c = P && P._vehicle; if (!c || P._aircraft || !canRough() || Math.abs(c.speed || c.v || 0) > 0.4 || stillT < 2) return null; T.x = px; T.z = pz; T.rough = "car"; return T; },
      options: [{ id: "car-sleep", slot: "e", campaignSafe: true, label: "Sleep in the car", onSelect: function () { rough("car"); } }],
    });
    // woken in the car, the man at the window: the same decision through the glass
    I.registerZone({
      id: "zone-car-robbed", thumb: "seat", kind: "carrobbed", prio: 14, driving: true,
      find: function () { const p = pack && pack.state === "scene" && pack.lead, e = p && p._ladder; return e && !e.paid && (g.cash | 0) > 0 && hyp(p.pos.x - CBZ.player.pos.x, p.pos.z - CBZ.player.pos.z) < 4 ? p : null; },
      options: [{ id: "car-pay", slot: "e", campaignSafe: true, label: function (p) { return "Pay $" + Math.min(g.cash | 0, p._ladder ? p._ladder.take : 0); }, onSelect: function (p) { if (CBZ.cityLadder) CBZ.cityLadder.pay(p); } }],
    });
    if (I.describe) { I.describe("carrobbed", function (p) { return { label: p && p.nameKnown ? p.name : "", note: "" }; }); I.describe("roughsleep", function (t) { return { label: t && t.rough === "ground" ? "" : "Bench", note: "Out in the open, with your pockets on you." }; }); I.describe("carsleep", function () { return { label: "Car", note: "Doors shut. It has windows." }; }); }
  }

  /* ================================================================ THE TICK
     34.4: after peds.js (34), city/ladder.js (34.3); before the hunt (34.7). */
  let stillT = 0, ox = null, oz = null, wasA = null;
  function tick(dt) {
    const A = city(), P = CBZ.player;
    if (!A || !P || !P.pos || g.state !== "playing" || CFG.NIGHT_STREET === false || guest()) { lastH = null; if (pack || beg || dial || posted.length) reset(); return; }
    if (A !== wasA) { if (wasA) reset(); wasA = A; }
    wire();
    dt = Math.min(dt || 0, 0.1);
    // which way you are going, as somebody behind you would say
    if (ox != null && dt > 0) { const vx = (P.pos.x - ox) / dt, vz = (P.pos.z - oz) / dt; if (vx * vx + vz * vz > 0.5) { const k = Math.min(1, dt * 2.5); P._nVx = P._nVx == null ? vx : P._nVx + (vx - P._nVx) * k; P._nVz = P._nVz == null ? vz : P._nVz + (vz - P._nVz) * k; stillT = 0; } else stillT += dt; }
    ox = P.pos.x; oz = P.pos.z;
    jumped();
    const night = nightOn();
    if (took) witness(P, dt);
    if (!night && !pack && !beg && !dial && !posted.length) { if ((turnT -= dt) <= 0) { turnT = 0.5; turn(A, P, false); } return; }
    senseT -= dt; let sense = 0;
    if (senseT <= 0) { sense = 0.2 - senseT; senseT = 0.2; look(A, P, sense); }
    if ((turnT -= dt) <= 0) { turnT = 0.5; turn(A, P, night); }
    if (night && (homeT -= dt) <= 0) { homeT = 6; homeless(A, P); }
    if ((cornerT -= dt) <= 0) { cornerT = 2.5; corners(P, night); }
    if (sense && posted.length) toll(P);
    if (pack) run(pack, P, A, dt, sense);
    else if (night && !P.dead) {
      coolT -= dt;
      if (coolT <= 0 && (tryT -= dt) <= 0) {
        tryT = 2.5;
        // where you are going, not only where you stand: under a lamp with a dark street ahead counts
        if (!S.off && !S.child && !S.gun && S.cop > 45 && !(g.wanted >= 2) && Math.max(S.score, S.lit > DARK ? S.score + 0.25 : 0) >= 0.42 && !busy()) pack = form(A, P);
      }
    }
    if (beg) begRun(P, dt);
    if (night && (killT -= dt) <= 0) { killT = 20; killer(A, P); }
    else if (night && !pack && !S.off && !P.dead && !S.child && S.crowd < 3 && (begT -= dt) <= 0) { begT = 6; if (!busy()) approach(P); }
  }
  // somebody is already in your face
  function busy() { const L = CBZ.cityLadder && CBZ.cityLadder.live; return !!(L && L.length) || !!(CBZ.cityQuiet && !CBZ.cityQuiet()) || !!(CBZ.player && CBZ.player._phys && CBZ.player._phys.down > 0); }
  function reset() {
    if (pack) { const k = pack; pack = null; k.men.forEach(letGo); }
    if (beg) { const b = beg; beg = null; letGo(b.man); }
    while (posted.length) unpost(posted.pop());
    if (dial && CBZ.CITY) { CBZ.CITY.ambientCops = dial.cops; CBZ.CITY.patrolCars = dial.cars; } dial = null;
    lose(); hunts = omenN = -1; coolT = 25; begT = 20; lastCash = null; showT = 0; sleeping = false; woke = -1;
  }
  CBZ.onUpdate(34.4, tick);

  CBZ.nightStreet = {
    rules: rules, pack: function () { return pack; }, sleep: sleep, rough: rough, took: function () { return took; }, hunters: hunters, reset: reset, _tick: tick,
    state: function () { return { night: nightOn(), pack: pack ? { state: pack.state, why: pack.why, men: pack.men.length, hard: pack.hard, d: Math.round(S.d) } : null, beggar: beg ? { said: beg.said } : null, mark: Math.round(S.score * 100) / 100, lit: Math.round(S.lit * 100) / 100, cop: Math.round(S.cop), crowd: S.crowd, corners: posted.length, next: Math.round(coolT), count: count, killer: { tonight: killerNight(), told: omenN === nightNo(), here: hunts === nightNo() } }; },
    // tools: this one now (a photograph, a check)
    force: function () { coolT = 0; tryT = 0; begT = 0; homeT = 0; },
  };
})();
