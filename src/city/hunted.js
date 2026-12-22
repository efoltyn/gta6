/* ============================================================
   city/hunted.js — THE MAN THEY COME FOR.

   OWNER: "when I order someone killed or detained it's realer".

   WHAT WAS WRONG. He did not know. Nothing made him look up before the first
   shot, and at an arrest one roll decided for everybody: 92 in 100 of all
   unarmed people said "Okay! Okay!", a governor and a thief alike, and a runner
   ran in a straight line from the nearest officer until 25 seconds were over.

   NOW, for whoever is hunted (city/manhunt.js) and for nobody else:
     he notices   armed people coming at him, when he can see them (his own
                  eyes: systems/brain.js, by the light there is), when they
                  shout, when he is hit, or when somebody warned him
     he decides   by who he is and what they want of him
                    boss   his men come first; he shoots, or he is gone
                    gang   runs, or shoots
                    name   (a senator, a governor, the rich) stands there, wants
                           to know who sent them, and has his lawyer called; from
                           a killing he runs like anybody
                    law    asks what this is, and lets it happen; not a killing
                    poor   runs: by the backs of the houses, and he hides well
                    man    stands there; one in four runs
     he runs      to where they will not see him: round something, away from all
                  of them, into the dark when there is some; and there he stands
                  still. Found again, he runs again, slower
     he gives up  out of breath and an armed man in front of him: hands up

   A MAN WHO GAVE UP UNDER A KILL ORDER is not shot by the state's men on their
   own account: city/orders.js asks you again.

   One look and at most one plan (32 sight lines) per second and a half for each
   hunted man. PUBLIC: CBZ.hunted = { step, who, shout, warn, state, audit }
   Check: node tools/hunted-check.mjs
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.hunted) return;

  const NOTICE_R = 30, LOOK_EVERY = 0.5, PLAN_EVERY = 1.5;
  const FACE_R = 4.6;                 // m: a gun this near is the end of running, sooner or later
  const AIM_R = 18;                   // m: men sent to kill stop and shoot from here; one who stands still puts his hands up before that, not at arm's length
  let CLOCK = 0;
  function safe(fn, d) { try { const v = fn(); return v == null ? (d == null ? null : d) : v; } catch (e) { return d == null ? null : d; } }
  function hyp(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
  function h01(s) { s = String(s); let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 100000) / 100000; }
  function key(t) { return t._sid || t.id || t.name || "x"; }
  function day() { return safe(function () { return CBZ.worldDay() | 0; }, 0); }
  function say(t, line, secs) { if (line && CBZ.citySay && t.group) safe(function () { CBZ.citySay(t, line, null, secs || 1.8); }); }

  // ---- who he is, in the one word that decides ---------------------------------------
  function who(t) {
    const job = String(t.job || "").toLowerCase();
    if (t.isBoss || t.rank === "boss" || /gang boss|kingpin/.test(job)) return "boss";
    if (t.gangId != null || t.gang) return "gang";
    if (t.kind === "cop" || t.organization === "military" || /police|officer|soldier|agent|secret service|sheriff|marine/.test(job)) return "law";
    if (t._congress || t._presOfficer || (t._presStaff && t._presStaff !== "driver") || t.vip || /governor|senator|minister|politician|ambassador|executive|president|mayor|commissioner|director|secretary of|judge|owner|billionaire/.test(job) || (t.wealth || 0) > 0.8) return "name";
    if (t.homeless || t.bum || /homeless|bum|beggar|drifter/.test(job) || (t.wealth != null && t.wealth < 0.22)) return "poor";
    return "man";
  }
  // the first seconds, with everything he has: a sprint, not a run
  const BURST = { boss: 1.05, gang: 1.24, name: 1.1, law: 1.15, poor: 1.26, man: 1.16 };
  const PACE = { boss: 4.3, gang: 5.2, name: 4.1, law: 5.0, poor: 5.3, man: 4.8 };
  const WORDS = {
    boss: { see: "You came to my street?", stay: "You know who my lawyer is.", quit: "Fine. Fine. I'll be out by Friday." },
    gang: { see: "Go! Go!", stay: "I ain't do nothing.", quit: "Alright! Alright!" },
    name: { see: "Do you know who I am?", stay: "Who gave that order? Call my lawyer.", quit: "Don't touch me! I'm coming." },
    law: { see: "What is this?", stay: "You're making a mistake.", quit: "I'm one of you!" },
    poor: { see: "Not me, man!", stay: "I was just standing here.", quit: "Okay! Don't hit me!" },
    man: { see: "What did I do?", stay: "You've got the wrong person.", quit: "Okay! Okay!" },
  };
  const KILL = { boss: "Put them down!", gang: "They're gonna kill me!", name: "They're going to kill me! Somebody!", law: "Don't do it!", poor: "No no no!", man: "Help! Help me!" };

  // what he does about it. The same man on the same day does the same thing.
  function decide(t, verb, o) {
    const w = who(t), r = h01("hunted:" + key(t) + ":" + verb + ":" + day()), wanted = (t.npcWanted | 0) > 0, gun = !!t.armed && !/bat|knife|shank|pipe/i.test(String(t.weapon || ""));
    const mates = (o && o.mates) | 0;
    if (verb === "kill") {
      if (gun && (w === "boss" ? r < 0.75 : w === "gang" ? r < 0.55 : w === "law" ? r < 0.7 : r < 0.2)) return "fight";
      return w === "man" && r > 0.86 ? "freeze" : "run";
    }
    if (w === "boss") return gun && mates > 1 && r < 0.6 ? "fight" : r < 0.8 ? "run" : "stay";
    if (w === "gang") return gun && r < 0.22 ? "fight" : r < 0.72 + (wanted ? 0.15 : 0) ? "run" : "stay";
    if (w === "poor") return r < 0.68 + (wanted ? 0.2 : 0) ? "run" : "stay";
    if (w === "law") return r < 0.12 ? "run" : "stay";
    if (w === "name") return r < 0.1 + (wanted ? 0.15 : 0) ? "run" : "stay";
    return gun && r < 0.06 ? "fight" : r < 0.24 + (wanted ? 0.3 : 0) ? "run" : "stay";
  }
  function matesOf(t) {
    const id = t.gangId != null ? t.gangId : t.gang && t.gang.id != null ? t.gang.id : t.gang, out = [];
    if (id == null) return out;
    const L = CBZ.cityPeds || [];
    for (let i = 0; i < L.length && out.length < 5; i++) {
      const q = L[i];
      if (!q || q === t || q.dead || !q.pos || q.restraint || (q.ko || 0) > 0 || q.inCar) continue;
      const g2 = q.gangId != null ? q.gangId : q.gang && q.gang.id != null ? q.gang.id : q.gang;
      if (g2 === id && hyp(q.pos.x, q.pos.z, t.pos.x, t.pos.z) < 45) out.push(q);
    }
    return out;
  }

  // ---- his state, on the hunt's own record ------------------------------------------------
  function rec(h) {
    return h.prey || (h.prey = { t: h.t, knows: false, how: null, act: null, wait: 0, next: 0, plan: null, planAt: -99, runT: 0, tries: 0, hiding: false, hideT: 0, quit: false, hp: h.t.hp, mine: false, ctl: false, said: {} });
  }
  function sayOnce(p, k, line, s) { if (p.said[k]) return; p.said[k] = true; say(p.t, line, s); }
  function verbOf(h) { return h.verb || (CBZ.custody && CBZ.custody.jobOf && safe(function () { return CBZ.custody.jobOf(h.t); }) ? "detain" : "kill"); }
  function able(t) { return !!t && !t.dead && !t.isPlayer && !t.player && !t.restraint && !(t.ko > 0) && !t.inCar && !t._npcAttached && !!t.pos; }
  // does he see this one (his eyes, his cone; an armed man running at you from the front)
  function sees(t, a) { const P = CBZ.brain && CBZ.brain.perception; return P && P.sees ? !!safe(function () { return P.sees(t, a, { range: NOTICE_R, eyeY: 1.5, targetY: 1.3 }); }, false) : hyp(t.pos.x, t.pos.z, a.pos.x, a.pos.z) < NOTICE_R; }
  function clear(ax, az, ay, bx, bz, by) { const P = CBZ.brain && CBZ.brain.perception; if (P && P.occluded) return !safe(function () { return P.occluded(ax, ay + 1.5, az, bx, by + 1.2, bz); }, false); return !CBZ.clearLineOfFire || !!safe(function () { return CBZ.clearLineOfFire(ax, ay + 1.5, az, bx, by + 1.2, bz); }, true); }
  function nearest(h) { let b = null, bd = 1e9; for (let i = 0; i < h.men.length; i++) { const a = h.men[i].a; if (!a || a.dead || !a.pos) continue; const d = hyp(a.pos.x, a.pos.z, h.t.pos.x, h.t.pos.z) + Math.abs((a.pos.y || 0) - (h.t.pos.y || 0)) * 3; if (d < bd) { bd = d; b = h.men[i]; } } return b ? { m: b, a: b.a, d: bd } : null; }
  // when did any of them last have him in sight
  function seenAgo(h) { let s = -99; for (let i = 0; i < h.men.length; i++) s = Math.max(s, h.men[i].seen); return h.clock - s; }

  function know(h, how) {
    const p = rec(h), t = h.t; if (p.knows) return;
    p.knows = true; p.how = how; const verb = verbOf(h), w = who(t), L = matesOf(t);
    p.act = p.act || decide(t, verb, { mates: L.length });
    // the news takes a moment to arrive: less when it is a shot
    p.wait = how === "hit" ? 0.1 : how === "warned" ? 0 : 0.35 + h01("wait:" + key(t)) * 0.7;
    if (how !== "shout") sayOnce(p, "see", verb === "kill" && how !== "warned" ? KILL[w] : WORDS[w].see);
    // HIS MEN. Whoever of his crew stands near comes between (a boss's crew at an
    // arrest is asked by city/protection.js challenged(), where the page has it)
    const by = nearest(h);
    if (L.length && by && how !== "warned" && (w === "boss" || p.act === "fight") && !(verb === "detain" && w === "boss" && CBZ.protection && CBZ.protection.challenged)) for (let i = 0; i < L.length; i++) { const q = L[i]; if (q.rage) continue; q.rage = by.a; q.state = "fight"; q.fear = 0; q.alarmed = Math.max(q.alarmed || 0, 8); }
    if (CBZ.presidency && CBZ.presidency.emit) safe(function () { CBZ.presidency.emit("hunted", { phase: "knows", how: how, name: t.name || null, act: p.act, verb: verb }); });
  }
  /* THE SHOUT (city/custody.js): "Police! Get on the ground!" He knows now, and
     this is his answer: run, fight, or null (he stands there), with his words. */
  function shout(t) {
    const M = CBZ.manhunt, h = M && M.of(t), w = who(t);
    let act;
    if (h) { h.verb = "detain"; know(h, "shout"); const p = rec(h); act = p.quit ? "stay" : p.act; p.wait = 0; } else act = decide(t, "detain", { mates: matesOf(t).length });
    const res = act === "run" ? "run" : act === "fight" ? "fight" : null;
    return { resist: res, who: w, line: res === "run" ? null : res === "fight" ? (w === "boss" ? "Take them!" : "Back off!") : WORDS[w].stay, talks: w === "name" && !res };
  }
  // SOMEBODY RANG HIM (city/sentmen.js warn): he is gone before they are there
  function warn(t) { const M = CBZ.manhunt; if (!t || !M) return; const h = M.open(t); if (h) { const p = rec(h); p.act = "run"; know(h, "warned"); } }

  // ---- where to ---------------------------------------------------------------------------------
  function planRun(h, p) {
    const t = h.t, G = CBZ.navGrid, men = h.men.map(function (m) { return m.a; }).filter(function (a) { return a && !a.dead && a.pos; }).sort(function (a, b) { return hyp(a.pos.x, a.pos.z, t.pos.x, t.pos.z) - hyp(b.pos.x, b.pos.z, t.pos.x, t.pos.z); }).slice(0, 2);
    const grid = G && G.ready && safe(function () { return G.ready(); }, false), y = t.pos.y || 0, off = h01("way:" + key(t) + p.tries + ":" + (p.turn | 0)) * 6.28;
    let best = null, bs = -1e9;
    for (let i = 0; i < 16; i++) {
      const a = off + i * Math.PI / 4 + (i > 7 ? 0.39 : 0), r = i > 7 ? 27 : 15, x = t.pos.x + Math.sin(a) * r, z = t.pos.z + Math.cos(a) * r;
      if (grid && y < 1.2 && G.inWindow && G.inWindow(x, z) && G.standable && safe(function () { return G.standable(x, z); }) === false) continue;
      let s = 0, hid = 0;
      for (let k = 0; k < men.length; k++) {
        const m = men[k].pos, d0 = hyp(m.x, m.z, t.pos.x, t.pos.z), d1 = hyp(m.x, m.z, x, z);
        s += Math.min(26, d1) * 0.8;
        // the way there must not lead past them
        const ax = (t.pos.x - m.x) / (d0 || 1), az = (t.pos.z - m.z) / (d0 || 1), dot = (x - t.pos.x) / r * ax + (z - t.pos.z) / r * az;
        if (dot < -0.35 && d0 < 22) s -= 26;
        if (!clear(m.x, m.z, m.y || 0, x, z, y)) hid++;
      }
      s += men.length ? hid / men.length * 30 : 0;
      const L = CBZ.lightAt ? safe(function () { return CBZ.lightAt(x, z); }, 1) : 1;
      s += (1 - Math.max(0, Math.min(1, L))) * 12;                                    // the dark is a place too
      if (s > bs) { bs = s; best = { x: x, y: y, z: z, hid: men.length > 0 && hid === men.length, light: L }; }
    }
    return best;
  }
  function take(p) { const t = p.t; if (p.mine) return; p.mine = true; p.ctl = !!t.controlled; t.controlled = true; t.path = null; t.finalGoal = null; t.staffPost = null; t.rage = null; if (t._propSeat && CBZ.propStand) safe(function () { CBZ.propStand(t); }); }
  function letGo(p) {
    if (!p.mine) return; p.mine = false; const t = p.t;
    if (p.house && CBZ.presidentOffice && CBZ.presidentOffice.walkCancel) safe(function () { CBZ.presidentOffice.walkCancel(t); });
    p.house = null; t.poseCower = 0;
    if (!t.dead && !t.restraint) { t.controlled = p.ctl; if (t.state === "flee") t.state = "walk"; }
    if (CBZ.protection && CBZ.protection.release) safe(function () { CBZ.protection.release(t); });
  }
  function legs(p, to, spd, dt) {
    const t = p.t, O = CBZ.presidentOffice, CU = CBZ.custody;
    // in the Mansion: out of it, by its doors and stairs
    if (O && O.houseOf && O.walkHouse && O._gateway && (p.house || safe(function () { return O.houseOf(t.pos); }))) {
      if (!p.house) { const G = safe(function () { return O._gateway(); }); p.house = G ? { x: G.inn.x + (h01("lawn:" + key(t)) - 0.5) * 60, y: 0, z: G.inn.z - 14 } : null; if (p.house && !safe(function () { return O.walkHouse(t, p.house, { tag: "hunted", speed: spd, done: function () { p.house = null; } }); }, false)) p.house = null; }
      if (p.house) { t.state = "walk"; return 1.3 + hyp(t.pos.x, t.pos.z, p.house.x, p.house.z); }
    }
    if (CU && CU.walk) return CU.walk(t, to.x, to.z, spd, dt, 0.8);
    return 99;
  }
  function giveUp(h, p) {
    const t = h.t; p.quit = true; p.hiding = false; letGo(p);
    t.rage = null; t.surrender = true; t.surrenderT = Math.max(t.surrenderT || 0, 12); t.poseHandsUp = true; if (t.char) t.char.handsUp = true;
    t.controlled = true; t.speed = 0; t.path = null; if (t.target && t.target.set) t.target.set(t.pos.x, 0, t.pos.z);
    // whoever has him in his sights takes his finger off, the crew you sent or not
    if (CBZ.cityOrders2 && CBZ.cityOrders2.holdFire) safe(function () { CBZ.cityOrders2.holdFire(t); });
    sayOnce(p, "quit", WORDS[who(t)].quit);
    if (CBZ.presidency && CBZ.presidency.emit) safe(function () { CBZ.presidency.emit("hunted", { phase: "quit", name: t.name || null, verb: verbOf(h) }); });
  }

  // ---- one hunted man, one frame (city/manhunt.js calls it while anybody is after him) ------------
  function step(h, dt) {
    const p = rec(h), t = h.t; CLOCK = h.clock;
    if (!able(t)) { letGo(p); return; }
    if (t.hp != null && p.hp != null && t.hp < p.hp - 0.5) know(h, "hit");
    p.hp = t.hp;
    if (!h.men.length && p.how !== "warned") return;
    if (CLOCK >= p.next) {
      p.next = CLOCK + LOOK_EVERY;
      if (!p.knows) {
        for (let i = 0; i < h.men.length; i++) {
          const a = h.men[i].a; if (!a || a.dead || !a.pos) continue;
          const d = hyp(a.pos.x, a.pos.z, t.pos.x, t.pos.z); if (d > NOTICE_R) continue;
          // a man in a suit walking by is nobody; one who runs at you, or has it out
          const at = a.rage === t || Math.abs(a.speed || 0) > 3.4 || (a._order && a._order.kind === "attack" && d < 16);
          if (at && (d < 5 || sees(t, a))) { know(h, "saw"); break; }
        }
      }
    }
    if (!p.knows || p.quit) { if (p.quit) { t.surrenderT = Math.max(t.surrenderT || 0, 3); t.speed = 0; } return; }
    if ((p.wait -= dt) > 0) return;
    const n = nearest(h), ago = seenAgo(h), kill = verbOf(h) === "kill";
    if (p.act === "stay") return;                                   // (the arrest is city/custody.js's from here)
    if (p.act === "freeze") { t.poseCower = Math.max(t.poseCower || 0, 1); t.speed = 0; if (n && n.d < (kill ? AIM_R : FACE_R) && (n.d < FACE_R || ago < 1)) giveUp(h, p); return; }
    if (p.act === "fight") {
      if (n && t.rage !== n.a) { if (CBZ.cityBrain && CBZ.cityBrain.unholster) safe(function () { CBZ.cityBrain.unholster(t); }); t.rage = n.a; t.state = "fight"; t.fear = 0; }
      // hurt, and nobody of his left: he runs after all
      if (t.maxHp && t.hp < t.maxHp * 0.4 && !matesOf(t).length) { p.act = "run"; t.rage = null; }
      return;
    }
    // ---- HE RUNS
    take(p);
    if (p.hiding) {
      p.hideT += dt; t.speed = 0; t.poseCower = Math.max(t.poseCower || 0, 1.2);
      if (CBZ.protection && CBZ.protection.release) safe(function () { CBZ.protection.release(t); });
      // seen, or somebody is about to fall over him
      if (ago < 0.8 || (n && n.d < 4.5 && ago < 6)) { p.hiding = false; p.hideT = 0; p.plan = null; p.tries++; t.poseCower = 0; }
      else return;
    }
    p.runT += dt;
    // a gun in front of him, and no breath left, or nowhere to go: most stop here,
    // some have to be thrown down
    if (n && n.d < FACE_R && ago < 1) {
      if (!p.near) { p.near = true; const q = h01("last:" + key(t) + p.tries); if (p.tries >= 2 || p.runT > 20 ? q > (kill ? 0.25 : 0.1) : p.runT > 5 && q > 0.55) { giveUp(h, p); return; } }
    } else if (!n || n.d > FACE_R + 3) p.near = false;
    if (!p.plan || CLOCK - p.planAt > PLAN_EVERY * (p.plan.hid ? 3 : 1)) { const q = planRun(h, p); p.planAt = CLOCK; if (q) p.plan = q; }
    if (!p.plan) return;
    // the first quarter of a minute is his best one
    const w = who(t), spd = PACE[w] * (p.runT < 11 ? BURST[w] : p.runT < 30 ? 1 : 0.84);
    const d = legs(p, p.plan, spd, dt);
    // no nearer to it for a second: something is in the way, another way then
    if (p.plan.best == null || d < p.plan.best - 0.4) { p.plan.best = d; p.plan.stall = 0; } else if ((p.plan.stall = (p.plan.stall || 0) + dt) > 1) { p.turn = (p.turn | 0) + 1; p.plan = null; p.planAt = -99; return; }
    if (d < 1.2) { if (ago > 2.2) { p.hiding = true; p.hideT = 0; } else { p.plan = null; p.planAt = -99; } }
  }
  // the hunt is over: he is a man in the street again, and does not stand there with his hands up
  function done(h) {
    const p = h.prey; if (!p) return; const t = h.t; letGo(p);
    if (p.quit && !t.dead && !t.restraint && !t._custody) { t.surrender = false; t.surrenderT = 0; t.poseHandsUp = false; if (t.char) t.char.handsUp = false; t.controlled = p.ctl; }
    if (p.knows && !t.dead && !t.restraint && !t._custody) {
      t.fear = Math.max(t.fear || 0, 4);
      // he was the President's guest, and has no other place in this world: he goes home
      const O = CBZ.presidentOffice;
      if (t._guestLoose && O && O.leaveHouse) { t._guestLoose = false; safe(function () { O.leaveHouse(t, "hunted"); }); }
    }
    h.prey = null;
  }

  CBZ.hunted = {
    step: step, done: done, who: who, decide: decide, shout: shout, warn: warn,
    state: function (t) { const h = CBZ.manhunt && CBZ.manhunt.of(t), p = h && h.prey; return p ? { knows: p.knows, how: p.how, act: p.act, hiding: p.hiding, quit: p.quit, tries: p.tries, runT: +p.runT.toFixed(1), plan: p.plan } : null; },
    quit: function (t) { const h = CBZ.manhunt && CBZ.manhunt.of(t); return !!(h && h.prey && h.prey.quit); },
    drives: function (t) { const h = CBZ.manhunt && CBZ.manhunt.of(t); return !!(h && h.prey && h.prey.act === "run" && !h.prey.quit); },
  };
})();
