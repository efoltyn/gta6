/* ============================================================
   systems/prisonshift_men.js — THE MEN, AS AN OFFICER MEETS THEM.

   systems/prisonshift.js is the job; this is the people in it.

     THE PAT-DOWN is real. What comes out of a man's pockets is what is in
     them (his own loadout, systems/economy.js), one thing at a time, held up
     between you: take it, write him up, or take what he offers to forget it.
     A man who has nothing says so and holds it against you. A man with a
     blade and nerve may not wait for your hands: he goes, and may throw it.
     THE HIT. Somebody with a reason (his own beef, entities/ai.js) and two
     friends bunch up near the man they want. A blade changes hands low, at
     the belt. They go quiet, they look at him, they look at you; everybody
     else finds somewhere to be, and the man himself may come and stand by
     you. Break it up, search the right one, or be too late.
     THE NEW MAN. The first morning somebody plants himself in your way to see
     what you do about it, with the yard watching.
     THE TIP. A man with something to tell will only tell it to you alone. It
     is about somebody who is really carrying, unless he is using you.
     THE SPRAY is any officer's (systems/prisonforce.js): the same can, the
     same stream, the same eyes. Here is what using it on him says about you.
     THE WALK. A hurt man goes to medical on his own feet, ahead of you, as
     long as you are behind him.
     THE JUMP. Men you have leaned on wait until you are alone with them. One
     talks, two come. If they put you on the floor they take your keys and
     your radio, and until you find who has them you have neither.
     YOUR HANDS. A man coming at you, running, or with steel out is fair. A man
     who gave up, is cuffed, down or blind, or who only swung after you did, is
     not. Whoever in uniform saw it comes over and it goes on your record; if
     none did, a man who saw may walk up to an officer and say so. Swing on a
     colleague twice, or kill a man who was not coming at you with anybody
     looking, and you are the one in the cuffs.
     THE RUNNER, on the morning of a dummy (prisonshift.js): lying up in the
     yard, then running, then out of wind.

   RESPECT (S.respect, -6..6) is what the yard thinks a word from you is worth.
   Following through raises it; letting go, taking smokes and walking away
   lower it. It decides who moves when told, who tries to buy you, who runs.

   HOW IT DRIVES A MAN: one record on him, n._sm = {k, ...}, answered from a
   wrap of CBZ.prisonBrain.inmateThink (cuffs, cases and officers' orders still
   come first). While it is on him his aiState is "shift", which is nobody
   else's word, so the curfew, the idle routine and the yard's own brawling
   leave him be. No record, no change: the inmate game never sees this file.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onUpdate) return;
  const SH = () => CBZ.prisonShift;
  const live = () => !!(SH() && SH().on());
  const P = () => CBZ.player;
  const alive = (a) => !!(a && a.group && !a.dead && !a.escaped && !(a.ko > 0));
  const inmate = (a) => !!(a && a.group && !a._crowd && (a.kind === "inmate" || a.role === "inmate"));
  const at = (a) => (a.group ? a.group.position : a.pos || a);
  const D = (a, b) => { const p = at(a), q = at(b); return Math.hypot(p.x - q.x, p.z - q.z); };
  const pick = (L) => L[(Math.random() * L.length) | 0];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const S = () => SH().state;
  const T = () => S().t;
  const OB = () => CBZ.officerBody;
  const per = (n) => n.personality || {};
  const nerve = (n) => (per(n).nerve != null ? per(n).nerve : 0.5);
  const greed = (n) => (per(n).greed != null ? per(n).greed : 0.5);
  const car = (n) => (n.yardCar != null && n.yardCar >= 0 ? n.yardCar : n.gang);
  const isBlade = (x) => /shiv|shank|razor/i.test(x);
  const KEYS = "Block Keys";
  function say(a, l, s) { SH().say(a, l, s); }
  function later(t, f) { SH().later(t, f); }
  // earned slowly, lost at once
  function respect(d) { const s = S(); if (d > 0) d *= 0.5; s.respect = clamp((s.respect || 0) + d, -6, 6); }
  const word = () => clamp((S().respect || 0) * 0.05 + (S().rec || 0) * 0.012, -0.35, 0.35);     // what yours is worth, -0.35 .. 0.35
  function grudge(n, d) { n.playerGrudge = clamp((n.playerGrudge || 0) + d, 0, 14); }

  /* ---- a body, told what to do ---- */
  function stop(n) { const p = n.group.position; if (n.target && n.target.set) n.target.set(p.x, 0, p.z); }
  function turn(n, x, z) { const p = n.group.position; n._faceYaw = Math.atan2(x - p.x, z - p.z); n._faceTTL = 0.4; }   // the mover turns him, at a man's rate
  function go(n, x, z, sp) { n.target.set(x, 0, z); n.pause = 0; return sp; }
  function pose(n, name) {
    const ch = n.char; if (!ch) return;
    name = name || null;
    if (!name && !n._smPose) return;
    if ((ch.pose || null) !== name && CBZ.setCharPose) CBZ.setCharPose(ch, name);
    n._smPose = name;
  }
  function set(n, m) { n._sm = m; m.t = m.t || 0; if (n.aiState === "wander" || n.aiState === "socialize" || !n.aiState) n.aiState = "shift"; }
  function done(n) {
    if (!n) return;
    n._sm = null; pose(n, null);
    if (n.aiState === "shift" || n.aiState === "escape") { n.aiState = "wander"; n.aiTimer = 1 + Math.random(); }
    if (n.char && !n._lawBy && !n.cuffed && !n.intimidMode) n.char.handsUp = false;
  }
  function up(n) { if ((n._propSeat || n._propLie || n._propBed) && CBZ.rest && CBZ.rest.up) { try { CBZ.rest.up(n); } catch (e) {} if (CBZ.prisonBrain && CBZ.prisonBrain.stoodUp) CBZ.prisonBrain.stoodUp(n, 40); } }
  function look(n, who, secs) { if (CBZ.npcStare) CBZ.npcStare(n, secs || 1.4, who === P() ? null : who); if (who === P()) n.stareAt = null; }
  function avert(n, secs, who) { if (CBZ.npcAvert) CBZ.npcAvert(n, secs || 1, who || null); }

  /* ==========================================================
     WHAT HE DOES, WHILE HE IS IN SOMETHING OF OURS
     ========================================================== */
  let HIT = null, TIP = null, TEST = null, JUMP = null;
  function think(n, dt) {
    const m = n._sm; if (!m) return null;
    if (!live() || !alive(n)) { done(n); return null; }
    m.t += dt;
    const p = n.group.position, q = P().pos, sp = n.baseSpeed || 1.5, dq = Math.hypot(p.x - q.x, p.z - q.z);
    // somebody has gone for him, or he for somebody: that is a fight now, and it is his
    if (m.k === "spent" || m.k === "run" || m.k === "hide") n.huntPlayer = 0;
    else if ((n.aiState === "fight" && n.foe) || (n.huntPlayer || 0) > 0) { done(n); return null; }
    if (n.aiState === "flee" && (m.k === "clear" || m.k === "test" || m.k === "tell" || m.k === "walk" || m.k === "ward")) { done(n); return null; }
    // a hand is on him (a pat-down, the cuffs going on): his body is that verb's
    if (CBZ.verbs && CBZ.verbs.sessionOf && CBZ.verbs.sessionOf(n)) { if (m.k !== "held") pose(n, null); stop(n); return 0; }
    n.social = null; n.foe = null; n._carErrand = null; n.aiTimer = Math.max(n.aiTimer || 0, 0.6);
    if (n.aiState === "wander" || n.aiState === "socialize" || !n.aiState) n.aiState = "shift";
    switch (m.k) {
      case "held": {                                       // found with it: hands on his head, facing you
        stop(n); turn(n, q.x, q.z); pose(n, "headHands");
        // he watches the thing in your hand, then your face
        if ((m.l = (m.l || 0) - dt) < 0) { m.l = 1.8 + Math.random(); look(n, P(), 1.6); }
        const walked = dq > 6.5;
        if (m.t > 26 || walked) {
          if (m.items.length) { say(n, walked ? pick(["Appreciate it, boss.", "That's what I thought."]) : "We good?", 2); n._psSoft = true; respect(-1); }
          done(n);
        }
        return 0;
      }
      case "bolt": {                                       // he goes, and hopes you are slow
        pose(n, null);
        // out of your sight and still holding it: over the shoulder it goes
        if (!m.threw && m.t > 1.3 && m.t < 5 && m.item && Math.random() < dt * 0.8) { m.threw = true; toss(n, m.item); }
        if (m.t > 5 + nerve(n) * 4) { m.k = "spent"; m.t = 0; return 0; }
        if (m.x == null || Math.hypot(m.x - p.x, m.z - p.z) < 2 || (m.re = (m.re || 0) - dt) < 0) { m.re = 1.4; const a = awayFrom(p, q, 14); m.x = a.x; m.z = a.z; }
        return go(n, m.x, m.z, 5.2 - Math.min(1.4, m.t * 0.2));
      }
      case "spent": {                                      // out of wind: hands on his knees, then up
        stop(n);
        if (m.t > 1.6 && dq < 7 && !m.up) { m.up = true; look(n, P(), 3); say(n, pick(["All right. All right.", "I'm done. I'm done.", "Okay. You got me."]), 2); }
        if (m.up) { pose(n, null); if (n.char) n.char.handsUp = true; turn(n, q.x, q.z); } else pose(n, "spent");
        if (m.t > (m.run ? (m.up ? 40 : 9) : 16)) {
          if (n.char) n.char.handsUp = false;
          if (m.run) { m.k = "run"; m.t = 0; m.up = false; m.wind = 5; } else done(n);
        }
        return 0;
      }
      case "hide": {
        // he lies still until a light is nearly on him, or he thinks it is
        const d = Math.hypot(m.x - p.x, m.z - p.z);
        if (d > 0.8 && m.t < 25) { pose(n, null); return go(n, m.x, m.z, sp * 1.4); }
        stop(n); pose(n, "layLow");
        const A = S().alarm;
        if (!A && dq > 3.4) return 0;                       // nobody is looking for him yet: he only has to be still
        // boots on gravel: he looks at whoever is near before he breaks
        let who = null, bd = 9;
        if (dq < 9) { who = q; bd = dq; }
        const G = CBZ.guards || [];
        for (let i = 0; i < G.length; i++) if (alive(G[i]) && SH().job(G[i]) === "sweep") { const g2 = D(G[i], n); if (g2 < bd) { bd = g2; who = G[i].group.position; } }
        if (!who) return 0;
        if ((m.l = (m.l || 0) - dt) < 0) { m.l = 0.9; if (CBZ.worldSfx && bd < 8 && Math.random() < 0.5) CBZ.worldSfx("cloth", p.x, p.z, { ref: 6, volume: 0.5 }); if (CBZ.npcStare) CBZ.npcStare(n, 1.2, who); }
        if (bd > 3.4 + nerve(n) * 2.6) return 0;           // the more nerve, the sooner he goes
        m.k = "run"; m.t = 0; m.wind = 7 + nerve(n) * 9;
        say(n, pick(["No, no, no!", "Not again!"]), 1.4);
        return 0;
      }
      case "run": {
        pose(n, null);
        n.aiState = "escape"; n._runWay = n._runWay || null;      // an officer who sees him takes it up (systems/brain_prison.js)
        m.wind -= dt;
        if (m.wind <= 0) { m.k = "spent"; m.t = 0; m.run = true; m.up = false; n.aiState = "shift"; return 0; }
        const G2 = CBZ.guards || []; let near = q, nd = dq;
        for (let i = 0; i < G2.length; i++) if (alive(G2[i])) { const d = D(G2[i], n); if (d < nd) { nd = d; near = G2[i].group.position; } }
        if (m.tx == null || Math.hypot(m.tx - p.x, m.tz - p.z) < 2 || (m.re = (m.re || 0) - dt) < 0) { m.re = 2.2; const a = awayFrom(p, near, 20); m.tx = a.x; m.tz = a.z; }
        return go(n, m.tx, m.tz, 3.6 + 1.7 * clamp(m.wind / 5, 0, 1));
      }
      case "gather": {                                     // the knot of them
        const d = Math.hypot(m.x - p.x, m.z - p.z), H = HIT; if (!H) { done(n); return null; }
        if (d > 0.45) { pose(n, null); return go(n, m.x, m.z, sp * (d > 6 ? 1.15 : 0.8)); }
        stop(n); turn(n, H.x, H.z);
        // heads together; one looks over at the man, one watches for you
        if ((m.l = (m.l == null ? Math.random() * 2 : m.l) - dt) < 0) {
          m.l = 1.6 + Math.random() * 2.2;
          if (n !== H.K && dq < 24 && Math.random() < 0.6) look(n, P(), 1.4); else look(n, H.V.group.position, 1.3);
        }
        if (!(OB() && OB().arm(n, "r"))) pose(n, "huddle");      // (unless his hand is passing something)
        return 0;
      }
      case "stalk": {                                      // he has made up his mind and is walking over
        const H = HIT; if (!H) { done(n); return null; }
        pose(n, null);
        const v = H.V.group.position; look(n, v, 0.6);
        return go(n, v.x, v.z, H.near < 5 ? sp * 1.55 : sp * 1.05);
      }
      case "screen": {                                     // his friend stands in your way
        const H = HIT || JUMP; if (!H || !H.K || m.t > 30) { done(n); return null; }
        const k = H.K.group.position, dx = q.x - k.x, dz = q.z - k.z, L = Math.hypot(dx, dz) || 1, r = Math.min(3.2, L * 0.5), s = m.side * 0.7;
        const x = k.x + (dx / L) * r - (dz / L) * s, z = k.z + (dz / L) * r + (dx / L) * s;
        if (dq < 3 && !m.said) { m.said = true; look(n, P(), 3); say(n, pick(["Hey, boss. Got a minute?", "Boss. My phone card's not working.", "What time's chow, boss?"]), 2.4); }
        if (Math.hypot(x - p.x, z - p.z) < 0.6) { stop(n); turn(n, q.x, q.z); return 0; }
        return go(n, x, z, sp * 1.5);
      }
      case "clear": {                                      // he wants no part of it
        if (m.t > 22) { done(n); return null; }
        if (Math.hypot(m.x - p.x, m.z - p.z) < 0.9) { stop(n); if (HIT && !m.av) { m.av = true; avert(n, 6, HIT.V.group.position); } return 0; }
        pose(n, null);
        return go(n, m.x, m.z, sp * (m.fast ? 1.5 : 0.95));
      }
      case "shelter": {                                    // the man they want has worked it out: he comes and stands by you
        const H = HIT; if (!H || H.V !== n) { done(n); return null; }
        if (dq > 30) { done(n); return null; }
        if (dq > 2.4) { pose(n, null); return go(n, q.x, q.z, sp * 1.35); }
        stop(n); turn(n, H.K.group.position.x, H.K.group.position.z);
        if (!m.said) { m.said = true; say(n, pick(["Mind if I stand here a minute, boss?", "Boss. Don't go anywhere."]), 2.8); }
        if ((m.l = (m.l || 0) - dt) < 0) { m.l = 1.5 + Math.random(); look(n, H.K.group.position, 1.2); }
        return 0;
      }
      case "tell": {                                       // he has something for you, and only you
        const t = TIP; if (!t || t.n !== n || t.phase === "said") { done(n); return null; }
        if (m.t > 160 || dq > 45) { TIP = null; done(n); return null; }
        const w = company(n);
        if (w && t.phase !== "talk") {                     // somebody is watching: he hangs back and looks at anything but you
          if ((m.av = (m.av || 0) - dt) < 0) { m.av = 3; if (Math.random() < 0.35) look(n, P(), 0.7); else avert(n, 1.6); }
          pose(n, null);
          // he drifts along after you, and lets you know once that this is not the place
          if (!m.hint && m.t > 14 && dq < 9) { m.hint = true; look(n, P(), 2); say(n, pick(["Not here, boss.", "Somewhere quiet, boss."]), 2.2); }
          if (dq > 5.5) return go(n, q.x, q.z, sp * (dq > 14 ? 1.2 : 0.85));
          stop(n); return 0;
        }
        if (dq > 1.9) { pose(n, null); return go(n, q.x, q.z, sp * 1.1); }
        stop(n); turn(n, q.x, q.z); pose(n, "huddle");
        if (t.phase !== "talk") { t.phase = "talk"; t.t = 0; say(n, pick(["Boss. Not so loud.", "You didn't hear this from me.", "Boss. A word."]), 2.6); }
        if ((m.av = (m.av || 1.5) - dt) < 0) { m.av = 2.4 + Math.random(); avert(n, 0.8); }
        if ((t.t += dt) > 22) { TIP = null; say(n, "Forget it.", 1.6); done(n); }
        return 0;
      }
      case "test": {                                       // in your way, arms folded, waiting to see
        const E = TEST; if (!E || E.n !== n) { done(n); return null; }
        if (E.phase === "come") {
          // where you are going, not where you are
          const vx = P()._vx || 0, vz = P()._vz || 0, x = q.x + clamp(vx, -2, 2) * 0.9, z = q.z + clamp(vz, -2, 2) * 0.9;
          pose(n, null);
          if (m.t > 40) { TEST = null; done(n); return null; }
          if (dq > 1.7) return go(n, x, z, sp * 1.15);
          E.phase = "stand"; E.t = 0; E.x = p.x; E.z = p.z; say(n, pick(["You lost, new guy?", "This is our spot, new guy.", "You don't look like you'll last."]), 2.6);
          look(n, P(), 6);
          E.crowd.forEach(function (o) { if (alive(o)) look(o, P(), 9); });
          return 0;
        }
        stop(n); turn(n, q.x, q.z); pose(n, "foldarms");
        E.t += dt;
        if (E.t > 30 || dq > 6.5) {                         // you went round him
          TEST = null; respect(-2); say(n, pick(["That's what I thought.", "Yeah. Keep walking."]), 2.4);
          E.crowd.forEach(function (o, i) { if (alive(o)) later(0.4 + i * 0.3, function () { if (alive(o) && CBZ.crowdVoiceAt) { try { CBZ.crowdVoiceAt(at(o).x, at(o).z, { kind: "laugh" }); } catch (e) {} } }); });
          done(n);
        }
        return 0;
      }
      case "walk": {                                       // ahead of you, to medical
        const d = Math.hypot(m.x - p.x, m.z - p.z), W = S().walk;
        if (!W || W.n !== n) { done(n); return null; }
        pose(n, null);
        if (d < 1.5) { W.there = true; m.k = "ward"; m.t = 0; return 0; }
        if (dq > 7.5 && m.go) { m.go = false; m.w = 0; }
        if (!m.go) {
          stop(n); turn(n, q.x, q.z); m.w = (m.w || 0) + dt;
          if (dq < 4.2) { m.go = true; m.nag = false; if (!m.first) { m.first = true; say(n, pick(["Yeah, I'm going.", "I can walk."]), 1.8); } }
          else if (m.w > 9 && !m.nag) { m.nag = true; if (dq < 24) say(n, pick(["You coming, boss?", "I'm bleeding here."]), 2); }
          if (m.w > 32 || dq > 60) { W.lost = true; done(n); return null; }
          return 0;
        }
        return go(n, m.x, m.z, clamp(sp * 0.92, 1.2, 1.8));
      }
      case "ward": {
        if (m.t > 45) { if (n.hp != null) n.hp = Math.max(n.hp, (n.maxHp || 100) * 0.8); done(n); return null; }
        if (Math.hypot(m.bx - p.x, m.bz - p.z) > 0.8 && m.t < 14) return go(n, m.bx, m.bz, sp * 0.8);
        stop(n); return 0;
      }
      case "lurk": {                                       // behind you, not hurrying
        const J = JUMP; if (!J) { done(n); return null; }
        const yaw = CBZ.playerChar ? CBZ.playerChar.group.rotation.y : 0, b = m.side * 0.7;
        const x = q.x - Math.sin(yaw + b) * J.r, z = q.z - Math.cos(yaw + b) * J.r;
        pose(n, null);
        if ((m.l = (m.l || 0) - dt) < 0) { m.l = 2; if (dq > 5) avert(n, 1.8); else look(n, P(), 1); }
        if (Math.hypot(x - p.x, z - p.z) < 0.7) { stop(n); turn(n, q.x, q.z); return 0; }
        return go(n, x, z, sp * 1.1);
      }
      case "rob": {                                        // you are on the floor and he is in your belt
        if (dq > 1.0 && m.t < 6) { pose(n, null); return go(n, q.x, q.z, sp * 1.5); }
        stop(n); turn(n, q.x, q.z); pose(n, "tend"); m.w = (m.w || 0) + dt;
        if (m.w > 1.7) {
          const st = S();
          if (st.has.keys) { st.has.keys = false; if (n.loadout) n.loadout.items.push(KEYS); else n.loadout = { cigs: 0, items: [KEYS] }; st.stolen = { n: n, t: T() }; if (CBZ.sfx) CBZ.sfx("coin", { volume: 0.5 }); }
          if (st.has.radio) { st.has.radio = false; st.radioGone = true; }
          const a = awayFrom(p, q, 16); m.k = "clear"; m.t = 0; m.x = a.x; m.z = a.z; m.fast = true;
        }
        return 0;
      }
    }
    done(n);
    return null;
  }
  // a way off that is open, walkable and gets him farther from what he is running from
  function awayFrom(p, q, r) {
    const N = CBZ.navGrid, a0 = Math.atan2(p.x - q.x, p.z - q.z); let best = null, bs = -1e9;
    for (let i = 0; i < 9; i++) {
      const a = a0 + (i - 4) * 0.42 + (Math.random() - 0.5) * 0.2;
      const x = clamp(p.x + Math.sin(a) * r, -42, 42), z = p.z > 52 ? p.z + Math.cos(a) * r : clamp(p.z + Math.cos(a) * r, 2, 50);
      if (N && !N.standable(x, z)) continue;
      const s = Math.hypot(x - q.x, z - q.z) - Math.abs(i - 4) * 0.8 - (N && N.lineBlocked(p.x, p.z, x, z, 0.5) ? 5 : 0);
      if (s > bs) { bs = s; best = { x: x, z: z }; }
    }
    return best || { x: p.x + (p.x - q.x), z: p.z + (p.z - q.z) };
  }
  // who is close enough, and turned enough, to see him talk to you
  function company(n) {
    const L = CBZ.npcs || [], p = n.group.position;
    for (let i = 0; i < L.length; i++) {
      const o = L[i]; if (o === n || !alive(o) || !inmate(o) || o._propLie) continue;
      const q = o.group.position, dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz); if (d > 7 || Math.abs((p.y || 0) - (q.y || 0)) > 2) continue;
      const f = o.group.rotation.y; if (d < 3 || (dx * Math.sin(f) + dz * Math.cos(f)) / d > 0.35) return o;
    }
    return null;
  }
  // an officer who can see you do it
  function badge(r, not) {
    const G = CBZ.guards || [], B = CBZ.brain && CBZ.brain.perception, q = P().pos;
    for (let i = 0; i < G.length; i++) { const g2 = G[i]; if (!alive(g2) || g2.asleep || g2 === not) continue; try { if (B && B.seesPoint && B.seesPoint(g2, q.x, q.y || 0, q.z, { range: r || 17 })) return g2; } catch (e) {} }
    return null;
  }
  // thrown away on the run: it lies where it lands, for you or for whoever gets there first
  function toss(n, item) {
    const L = n.loadout && n.loadout.items, i = L ? L.indexOf(item) : -1; if (i < 0 || !CBZ.prisonDropOne) return;
    L.splice(i, 1);
    const p = n.group.position, a = n.group.rotation.y + (Math.random() < 0.5 ? 1.7 : -1.7);
    try { CBZ.prisonDropOne(item, p.x, 1.1, p.z, { dir: a, speed: 3.2, up: 2.0 }); } catch (e) {}
    if (CBZ.worldSfx) CBZ.worldSfx("metal_hit", p.x, p.z, { ref: 7, volume: 0.35 });
  }
  function wrap() {
    const B = CBZ.prisonBrain; if (!B || !B.inmateThink) return false; if (B._men) return true;
    const was = B.inmateThink; B._men = true;
    B.inmateThink = function (n, dt) {
      const r = was.call(B, n, dt), m = n._sm;
      if (!m) return r;
      if (r == null) return think(n, dt);
      // cuffs, a case, an officer's word or a face full of spray has him now;
      // a runner is still a runner after any of them but the first
      if (n.cuffed) { done(n); return r; }
      if (m.k === "run" || m.k === "spent" || m.k === "hide") { pose(n, null); return r; }
      done(n);
      return r;
    };
    return true;
  }

  /* ==========================================================
     THE PAT-DOWN, AND WHAT YOU DO ABOUT IT
     ========================================================== */
  // a reason he would have to admit is one
  function reason(n) { return n._shankOut || (n.huntPlayer || 0) > 0 || n.aiState === "fight" || n.copMarked > 0 || (HIT && (HIT.K === n || HIT.L.indexOf(n) >= 0)) || (TEST && TEST.n === n) || (n._tipped || 0) > T() || caught(n); }
  const caught = (n) => n._psCaught != null && T() - n._psCaught < 40;
  // what a hand would find on him. On his own bars while his cell is gone through, what he keeps in there is in there
  const onHim = (n) => (n._toss && CBZ.cellToss && CBZ.cellToss.keeps(n) ? [] : SH().carried(n));
  function search(n) {
    if (!SH().free() || (n._sm && (n._sm.k === "bolt" || n._sm.k === "run"))) return { ok: false, msg: "" };
    n._copSearched = (n._copSearched | 0) + 1;              // the Warden's "toss that man", done (systems/prisonwarden.js)
    if (n.intimidMode && CBZ.intimidateRelease) CBZ.intimidateRelease(n);
    if (CBZ.prisonDemand && CBZ.prisonDemand.cancel) CBZ.prisonDemand.cancel(n);
    const has = onHim(n), why = reason(n), st = S();
    st.searches++; st.daySearch++;
    const still = n.cuffed || (n.char && (n.char.handsUp || n.char.surrender)) || n._ocT > 0 || (n._sm && n._sm.k === "spent");
    // steel or keys on him, nerve, and room to run
    const flight = nerve(n) - 0.52 - word() + (has.some(isBlade) ? 0.14 : 0) + (has.indexOf(KEYS) >= 0 ? 0.3 : 0);
    if (has.length && !still && flight > 0 && Math.random() < flight * 1.6) {
      up(n); say(n, pick(["Nah. Not today.", "I didn't do nothing!"]), 1.6);
      if (HIT && HIT.K === n) broke("ran");
      n._toss = null; set(n, { k: "bolt", item: has[0] }); n._psCaught = T() + 20; n._psWhat = "running";
      SH().me("Stop!", 1.2);
      const g2 = nearGuard(n, 26); if (g2) later(1.2, function () { if (alive(n) && CBZ.prisonBrain) CBZ.prisonBrain.beginCase(g2, n, "fight"); });
      return { ok: true, msg: "" };
    }
    up(n);
    const V = CBZ.verbs, h = V && V.frisk ? V.frisk(V.playerActor(), n, { far: true, onOutcome: function () { felt(n, why); } }) : null;
    if (CBZ.sfx) CBZ.sfx("cloth", { volume: 0.45 });
    if (!h) felt(n, why);
    return { ok: true, msg: "" };
  }
  function felt(n, why) {
    if (n.copMarked > 0) n.copMarked = 0;
    if (!alive(n)) return;
    const items = onHim(n);
    if (!items.length) {
      n._psEmpty = T();
      if (why) say(n, pick(["See? Nothing.", "Happy?"]), 1.8);
      else {
        n._psClean = (n._psClean || 0) + 1; grudge(n, 1.5);
        say(n, n._psClean > 1 ? pick(["Again? What's your problem?", "You got it in for me, boss."]) : pick(["Told you. Nothing.", "Every day with this."]), 2.2);
        // his friends saw you do it for nothing
        (CBZ.npcs || []).forEach(function (o) { if (o !== n && alive(o) && inmate(o) && car(o) === car(n) && D(o, n) < 10) { grudge(o, 0.5); look(o, P(), 2.5); } });
        if (n._psClean > 2) SH().bad(1, "leaning on him", "Ground tier, that's three times on one man.");
      }
      n._tipped = 0;
      return;
    }
    if (n.cuffed) { show(items[0]); n._found = { items: items }; return; }
    const cigs = n.loadout ? n.loadout.cigs | 0 : 0, m = { k: "held", items: items, offer: 0 };
    set(n, m); show(items[0]);
    // what he says to it is who he is, and what he has heard about you
    const buys = cigs >= 3 && items[0] !== KEYS && (greed(n) < 0.8 || n._psSoft) && nerve(n) - word() > 0.35;
    if (buys) m.offer = Math.max(3, Math.round(cigs * (0.5 + 0.4 * (1 - greed(n)))));
    later(0.9, function () {
      if (n._sm !== m) return;
      if (n._psOwed && items[0] !== KEYS) say(n, pick(["You owe me, boss.", "Remember what I told you?"]), 2.8);
      else if (items[0] === KEYS) say(n, pick(["Found them. I was gonna turn them in.", "They were on the floor, boss."]), 2.6);
      else if (buys) say(n, n._psBought ? "Same as last time, boss?" : pick(["You never saw that. Take these.", "We can work this out, boss.", "Come on. Everybody else does."]), 2.8);
      else if (nerve(n) < 0.45) say(n, pick(["Please. They'll kill me without it.", "It's not mine, I swear."]), 2.6);
      else say(n, pick(["Holding it for a friend.", "Never seen it before."]), 2.6);
    });
  }
  // held up between the two of you
  function show(it) { if (OB()) OB().start(P(), "show", { item: it, secs: 2.4 }); if (CBZ.sfx) CBZ.sfx(isBlade(it) || it === KEYS ? "coin" : "cloth", { volume: 0.4 }); }
  const found = (n) => (n._sm && n._sm.k === "held" ? n._sm : n.cuffed && n._found ? n._found : null);
  // the ring back on your belt, and the set he had off your shoulder with it
  function gotKeys() {
    const st = S(), R = CBZ.shiftRoom; st.has.keys = true; st.stolen = null; if (R) R.mesh.keys.visible = false;
    if (st.radioGone) { st.radioGone = false; st.has.radio = true; }
    if (CBZ.sfx) CBZ.sfx("coin", { volume: 0.5 });
    SH().good(2, "keys back", "Good. Keep them on your belt.");
  }
  function takeIt(n) {
    const m = found(n); if (!m || !m.items.length || !SH().free()) return;
    const it = m.items.shift(), V = CBZ.verbs; if (OB()) OB().stop(P(), "show");
    const got = function () {
      if (it === KEYS) {
        const L = n.loadout.items, i = L.indexOf(KEYS); if (i >= 0) L.splice(i, 1);
        n._psCaught = T(); n._psWhat = "keys"; gotKeys();
      } else {
        SH().seize(n, it);
        SH().good(1, "found");
        if (n._psOwed) { n._psOwed = false; grudge(n, 4); }       // he told you something once, and this is what it got him
        if (isBlade(it)) { n._shankOut = false; n.armed = false; if (HIT && HIT.K === n) broke("blade"); respect(1); }
        if ((n._tipped || 0) > T()) { n._tipped = 0; SH().good(1, "tip"); }
      }
      if (m.items.length) show(m.items[0]);
      else { m.offer = 0; if (m.t != null) m.t = Math.max(m.t, 14); if (n.cuffed) n._found = null; }
    };
    if (V && V.takeFrom) V.takeFrom(P(), n, { at: "pocketR", kind: isBlade(it) || it === KEYS ? "key" : "box", onTaken: got, key: (n.id || n.group.id) + it }); else got();
  }
  /* A TICKET is a real thing that happens to him: he is sent to his cell and
     stays there while the yard is open. A blade, your keys or the third one,
     and an officer comes, cuffs him and walks him. */
  function write(n) {
    if (!SH().free() || !OB()) return;
    const m = found(n), what = (m && m.items[0]) || n._psWhat || "";
    const hot = /shiv|shank|gun|pistol|revolver|blade|keys/i.test(what);
    if (m && m.t != null) m.t = 0;
    // the clipboard out, three lines on it, and it is done when it is away again
    const B = OB().start(P(), "board", { mode: "write", secs: 2.6, onEnd: function (a, whole) {
      if (!whole || !alive(n)) return;
      const st = S(); st.writes++; st.dayWrites++;
      n._tickets = (n._tickets || 0) + 1; n._psCaught = null; n._psWhat = null;
      grudge(n, 2 + (1 - nerve(n))); respect(hot ? 1 : 0.7);
      SH().good(hot ? 2 : 1, "ticket");
      if (CBZ.sfx) CBZ.sfx("paper", { volume: 0.6 });
      if (TEST && TEST.n === n) { TEST = null; respect(1.5); }
      if (!n.cuffed) say(n, n._tickets > 1 ? pick(["You're writing me again?", "I'll remember this."]) : pick(["Man, come on.", "For that? Come on.", "That's my yard time."]), 2.2);
      const cuffed = n.cuffed; done(n);
      if (cuffed) return;
      if (hot || n._tickets >= 3) { const g2 = nearGuard(n, 60); if (g2 && CBZ.prisonBrain) { say(g2, "I got him.", 1.6); later(1.2, function () { if (alive(n) && !n.cuffed) CBZ.prisonBrain.beginCase(g2, n, "contraband"); }); return; } }
      keepIn(n, hot ? 150 : 75);
    } });
    if (B) [0, 1.15, 1.85].forEach(function (t) { later(t, function () { if (OB().on(P(), "board") === B) B.tick(); }); });
  }
  // to his cell on his own feet, and kept there (systems/brain_prison.js KEPT IN)
  function keepIn(n, secs) {
    const b = CBZ.prisonRest && CBZ.prisonRest.place ? CBZ.prisonRest.place(n) : null, q = b && CBZ.rest.approach(b);
    if (q && isFinite(q.x)) { n._lawHome = { x: q.x, z: q.z }; n._confineT = Math.max(n._confineT || 0, secs); }
  }
  function bribe(n) {
    const m = n._sm; if (!m || m.k !== "held" || !(m.offer > 0) || !SH().free()) return;
    const amt = Math.min(m.offer, n.loadout ? n.loadout.cigs | 0 : m.offer), V = CBZ.verbs, st = S(); if (OB()) OB().stop(P(), "show");
    const got = function () {
      if (n.loadout) n.loadout.cigs = Math.max(0, n.loadout.cigs - amt);
      if (CBZ.econ && CBZ.econ.addCigs) CBZ.econ.addCigs(amt);
      n._psSoft = true; n._psBought = (n._psBought || 0) + 1; n.playerGrudge = Math.max(0, (n.playerGrudge || 0) - 3); respect(-1.5);
      st.hist.bribes++;
      // the word goes round his car: this one can be had
      (CBZ.npcs || []).forEach(function (o) { if (alive(o) && inmate(o) && car(o) === car(n) && Math.random() < 0.5) o._psSoft = true; });
      const g2 = badge(); if (g2 && !g2.corrupt) { st.hist.sold = true; if (CBZ.guardLookAt) CBZ.guardLookAt(g2, P().pos.x, P().pos.z); later(0.8, function () { say(g2, pick(["What was that?", "I saw that."]), 2); }); }
      say(n, pick(["Pleasure, boss.", "You're all right, boss."]), 2); done(n);
    };
    if (V && V.takeFrom) V.takeFrom(P(), n, { at: "pocketL", kind: "box", onTaken: got, key: (n.id || n.group.id) + "smokes" + (st.t | 0) }); else got();
  }
  function letGo(n) { SH().me("Go on.", 1.4); const m = found(n); if (m && m.items.length) { n._psSoft = !n._psOwed; if (!n._psOwed) respect(-0.7); n._psOwed = false; n.playerGrudge = Math.max(0, (n.playerGrudge || 0) - 1); later(0.6, function () { say(n, pick(["Thanks, boss.", "I owe you one."]), 2); }); } n._found = null; done(n); }
  function nearGuard(n, r) {
    const L = SH().officers().filter(function (g2) { return !g2._yardCase && !g2._duty && !g2._escort && !(g2.hunt > 0) && !(g2._job && !g2._job.soft) && D(g2, n) < r; });
    L.sort(function (a, b) { return D(a, n) - D(b, n); });
    return L[0] || null;
  }

  /* ---------------- the spray ----------------
     The can, the stream and what it does to a pair of eyes are any officer's
     (systems/prisonforce.js). What is yours is having used it. */
  function spray(n) {
    const st = S(), F = CBZ.prisonForce; if (!(st.has.spray > 0) || !SH().free() || !F) return;
    if (F.spray(P(), n, { secs: 0.9, hit: function (o) { burned(o, n); } })) st.has.spray--;
  }
  // told while he is still doing what he was doing
  function burned(o, meant) {
    if (!live() || o === P()) return;
    if (!inmate(o)) { SH().bad(1, "spray"); if (CBZ.guardLookAt) CBZ.guardLookAt(o, P().pos.x, P().pos.z); return; }
    const mad = o.foe || (o.huntPlayer || 0) > 0 || o._shankOut, why = reason(o) || hostile(o), m = o._sm;
    // (it has him by now: whether he had given up is a question about the second before)
    const quit = o.cuffed || o.ko > 0 || (o.char && (o.char.handsUp || o.char.surrender)) || (m && m.k === "spent");
    up(o);
    if (o === meant) { if (why && !quit && !beaten(o)) o._psFair = T(); else force(o, false, null); } else if (!why) grudge(o, 2);
    if (mad) { o._psWhat = o._shankOut ? "blade" : "fighting"; respect(0.5); }
    if (mad || o === meant) o._psCaught = T();
    o._brokenUpT = Math.max(o._brokenUpT || 0, 20);
    if (o.char) o.char.fightStance = false;
    if (HIT && HIT.K === o) broke("spray");
    if (TEST && TEST.n === o) TEST = null;
    if (m && m.k !== "run" && m.k !== "spent" && m.k !== "hide") done(o);
  }

  /* ==========================================================
     THE HIT
     ========================================================== */
  function inYard(n) { const p = n.group.position; return Math.abs(p.x) < 44 && p.z > -6 && p.z < 52 && (p.y || 0) < 1; }
  function able(n) { return alive(n) && inmate(n) && !n._sm && !n.cuffed && !n._lawBy && !(n.huntPlayer > 0) && !(n._confineT > 0) && (n.aiState === "wander" || n.aiState === "socialize" || !n.aiState) && n.role !== "merchant" && n.role !== "dealer" && !(CBZ.verbs && CBZ.verbs.sessionOf && CBZ.verbs.sessionOf(n)); }
  function alone(n, L) { let d = 9; for (let i = 0; i < L.length; i++) if (L[i] !== n && car(L[i]) === car(n)) d = Math.min(d, D(L[i], n)); return d; }
  const steel = (n) => SH().carried(n).some(isBlade);
  function brew() {
    if ((S().brewN | 0) >= 3) return;                      // a yard only has so much of it in one day
    if (HIT || JUMP || TEST) return again(brew, 0.35);
    const L = (CBZ.npcs || []).filter(function (n) { return able(n) && inYard(n); });
    if (L.length < 8) return again(brew, 0.35);
    // who has the reason. The worst beef on the yard, or the car with the most
    // men and somebody of another car standing on his own.
    let K = null, V = null, w = 0;
    L.forEach(function (n) { (n._beef || []).forEach(function (b) { if (b.w > w && L.indexOf(b.who) >= 0 && car(b.who) !== car(n)) { w = b.w; K = n; V = b.who; } }); });
    if (!K) {
      const N = {}; L.forEach(function (n) { const c = car(n); (N[c] = N[c] || []).push(n); });
      const cs = Object.keys(N).filter(function (c) { return N[c].length >= 3; }); if (!cs.length) return;
      const crew = N[pick(cs)], bold = (n) => nerve(n) + (steel(n) ? 0.6 : 0);
      K = crew.slice().sort(function (a, b) { return bold(b) - bold(a); })[0];
      V = L.filter(function (n) { return car(n) !== car(K) && !n.isLeader; }).sort(function (a, b) { return alone(b, L) - alone(a, L); })[0];
    }
    if (!K || !V) return;
    const mates = L.filter(function (n) { return n !== K && n !== V && car(n) === car(K); }).sort(function (a, b) { return D(a, K) - D(b, K); }).slice(0, 2);
    // the blade: his own, or a friend is bringing it (he hands it over in the huddle)
    const own = steel(K); let bringer = null;
    if (!own && mates.length) { bringer = mates[0]; if (!steel(bringer)) { CBZ.econ.rollDrops(bringer, { peek: true }); if (bringer.loadout) bringer.loadout.items.push("Shiv"); } }
    // where they stand: seven metres off him, open ground, in sight of him
    const v = V.group.position, N2 = CBZ.navGrid; let spot = null;
    for (let i = 0; i < 16 && !spot; i++) { const a = i * 2.4, r = 6.5 + (i % 3) * 0.8, x = v.x + Math.sin(a) * r, z = v.z + Math.cos(a) * r; if (Math.abs(x) < 42 && z > 0 && z < 50 && (!N2 || (N2.standable(x, z) && !N2.lineBlocked(x, z, v.x, v.z, 0.5)))) spot = { x: x, z: z }; }
    if (!spot) spot = { x: clamp(v.x + 6, -42, 42), z: v.z };
    HIT = { K: K, V: V, L: mates, bringer: bringer, x: spot.x, z: spot.z, t: 0, st: 0, phase: "gather", hold: 24 + Math.random() * 14, patience: 0, near: 99, asked: 0 };
    [K].concat(mates).forEach(function (n, i, A) { const a = i / A.length * 6.283 + 0.6; up(n); set(n, { k: "gather", x: spot.x + Math.sin(a) * 0.62, z: spot.z + Math.cos(a) * 0.62 }); });
    log.brews++; S().brewN++;
  }
  function again(fn, h) { S().events.push({ h: CBZ.clock.hour() + h, fn: fn }); }
  function scatter(H, keep) { [H.K].concat(H.L).forEach(function (n) { if (n === keep || !n._sm || n._sm.k === "held" || n._sm.k === "bolt") return; const a = awayFrom(n.group.position, H.V.group.position, 9 + Math.random() * 5); pose(n, null); set(n, { k: "clear", x: a.x, z: a.z }); }); if (H.V._sm && H.V._sm.k === "shelter") done(H.V); }
  function broke(how) {
    const H = HIT; if (!H) return;
    HIT = null; H.phase = "over"; log.broke++;
    S().hist.saved = true; SH().good(how === "blade" ? 3 : 2, "stopped it"); respect(1);
    scatter(H, null);
    [H.K].concat(H.L).forEach(function (n) { n._brokenUpT = Math.max(n._brokenUpT || 0, 30); });
    // broken up is not over: he still has it, and he still wants him
    if (how === "talk" && Math.random() < 0.6) { const K = H.K; again(function () { if (alive(K) && steel(K)) { const b = K._beef || (K._beef = []); b.push({ who: H.V, w: 9 }); brew(); } }, 1.3); }
  }
  // "Break it up." Who listens is who he is, and who you are to him.
  function spread(n) {
    const H = HIT; if (!H || !SH().order(1.8)) return;
    SH().me(pick(["Break it up.", "Spread out. Now.", "Move along."]), 1.8);
    H.asked++;
    const K = H.K, guts = nerve(K) - word() + (P().hp < 50 ? 0.1 : 0) - (badge(22) ? 0.12 : 0);
    later(0.9, function () {
      if (HIT !== H) return;
      if (H.asked >= 3 || guts < 0.55 + (H.asked - 1) * 0.16) { say(n, pick(["All good, boss.", "Just talking.", "We're moving."]), 2); broke("talk"); return; }
      say(K, pick(["We're just standing here.", "Ain't no law against talking.", "You're new. Keep walking."]), 2.4);
      look(K, P(), 4); H.hold += 6;                         // he is looking at you now, not at him
    });
  }
  function drop(H) { HIT = null; H.phase = "over"; scatter(H, null); }
  // out of one hand and into another, low, between them (entities/officerbody.js)
  function hand2(a, b, it, meet) { const B = OB(); if (B) { B.start(a, "pass", { gives: it, meet: meet }); B.start(b, "pass", { takes: it, meet: meet }); } }
  function hitTick(dt) {
    const H = HIT; if (!H) return;
    H.t += dt;
    const K = H.K, V = H.V, q = P().pos;
    if (!alive(K) || !alive(V) || K.cuffed) { const lost = !alive(V) && H.phase === "blood"; drop(H); if (lost) killed(H); return; }
    H.near = D(K, V);
    if (H.phase === "gather") {
      if (!K._sm || K._sm.k !== "gather") { if (!K._sm || K._sm.k !== "held") drop(H); return; }
      if (Math.hypot(K.group.position.x - H.x, K.group.position.z - H.z) > 1.4) { if (H.t > 45) drop(H); return; }
      H.st += dt;
      // the blade goes from one hand to the other, low, in the middle of them
      if (H.bringer && !H.passed && H.st > 3.5 && H.bringer._sm && D(H.bringer, K) < 1.7) {
        H.passed = true;
        const a = K.group.position, b = H.bringer.group.position, meet = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, i = H.bringer.loadout ? H.bringer.loadout.items.findIndex(isBlade) : -1;
        if (i >= 0) {
          const it = H.bringer.loadout.items.splice(i, 1)[0]; CBZ.econ.rollDrops(K, { peek: true }); if (K.loadout) K.loadout.items.push(it);
          pose(K, null); pose(H.bringer, null);
          hand2(H.bringer, K, it, meet);
          H.L.forEach(function (o) { if (o !== H.bringer) look(o, P(), 2); });
        }
      }
      // the yard feels it: the men around him find somewhere else to be
      if (!H.cleared && H.st > 6) {
        H.cleared = true;
        (CBZ.npcs || []).forEach(function (o) { if (o === V || !able(o) || !inYard(o) || D(o, V) > 9.5) return; up(o); const a = awayFrom(o.group.position, V.group.position, 11 + Math.random() * 5); set(o, { k: "clear", x: a.x, z: a.z }); });
      }
      // and so may he, if he is the kind who looks round
      if (!H.knew && H.st > 11) { H.knew = true; if (nerve(V) < 0.6 && able(V) && D(V, { pos: q }) < 28 && Math.random() < 0.6) { up(V); set(V, { k: "shelter" }); } }
      // an officer standing on top of them, or beside him: not now
      const me = Math.hypot(q.x - H.x, q.z - H.z), by = Math.hypot(q.x - V.group.position.x, q.z - V.group.position.z);
      if (me < 4.5 || by < 3.2) {
        H.patience += dt;
        if (H.patience > 7 && !H.staring && me < 6) { H.staring = true; look(K, P(), 3); say(H.L[0] || K, pick(["You need something, boss?", "Can we help you?"]), 2); }
        if (H.patience > 17) broke("talk");
        return;
      }
      if (H.st > H.hold && (H.passed || !H.bringer)) { H.phase = "go"; H.gt = 0; pose(K, null); set(K, { k: "stalk" }); H.L.forEach(function (n, i) { if (n._sm && n._sm.k === "gather") { pose(n, null); set(n, { k: "screen", side: i ? 1 : -1 }); } }); if (V._sm && V._sm.k === "shelter") done(V); }
      return;
    }
    if (H.phase === "go") {
      H.gt += dt;
      if (!K._sm || K._sm.k !== "stalk") {
        // your order, your hands or your spray got to him first
        if (!K._sm && D(K, { pos: q }) < 10) broke("talk"); else if (!K._sm || K._sm.k !== "held") drop(H);
        return;
      }
      if (H.near < 1.55) {
        H.phase = "blood"; H.bt = 0; log.stabs++;
        done(K); up(V); if (V._sm) done(V);
        K.aiState = "fight"; K.foe = V; K.hitCD = 0; K._fightStarter = K; V._fightStarter = K;
        if (CBZ.prisonBrain && CBZ.prisonBrain.crime) CBZ.prisonBrain.crime("fight", V.group.position.x, V.group.position.z, K, 0.7, { victim: V });
      } else if (H.gt > 26) drop(H);
      return;
    }
    if (H.phase === "blood") {
      H.bt += dt;
      if (H.bt > 3 && !H.scr) { H.scr = true; H.L.forEach(function (n) { if (n._sm && n._sm.k === "screen") { const a = awayFrom(n.group.position, V.group.position, 14); set(n, { k: "clear", x: a.x, z: a.z, fast: true }); } }); }
      if (K.aiState === "fight" && K.foe === V) return;
      HIT = null; H.phase = "over";
      // it stopped because you were standing there, or it stopped without you
      if (D(V, { pos: q }) < 12) { S().hist.saved = true; SH().good(2, "got there"); respect(1); } else SH().bad(1, "hurt", "Somebody else had to break that up.");
      K._psCaught = T(); K._psWhat = "blade"; hurt(V);
    }
  }
  function killed(H) {
    log.lost++; respect(-1);
    if (H.V.dead) { S().hist.lost++; SH().bad(4, "death", "Man down on the yard. Where were you?"); if (CBZ.lockdown) CBZ.lockdown.begin("killing", { hunt: false, max: 40 }); }
    else SH().bad(2, "hurt", "He's going to medical. Wake up out there.");
    if (alive(H.K)) { H.K._psCaught = T() + 30; H.K._psWhat = "blade"; }
  }

  /* ---- A HURT MAN WALKS TO MEDICAL (the infirmary, world/southblock.js:
     its door is on the west side at z 96), and you walk behind him. ---- */
  function hurt(n) {
    if (!alive(n) || S().walk || (n.hp != null && n.hp > (n.maxHp || 100) * 0.75)) return;
    later(4, function () { if (alive(n) && able(n)) order(n); });
  }
  function order(n) {
    SH().ring({ line: "Walk " + SH().name(n) + " to medical.", copy: function () {
      if (!alive(n) || n._sm || n.cuffed) return;
      up(n); S().walk = { n: n, t: 0 }; set(n, { k: "walk", x: 27.6, z: 96, bx: 31.5 + Math.random() * 6, bz: 92.2 }); look(n, P(), 4);
    } });
  }
  function walkTick(dt) {
    const W = S().walk; if (!W) return;
    W.t += dt;
    if (W.there) { S().walk = null; SH().good(2, "walked him"); say(W.n, pick(["Thanks, boss.", "This is me."]), 2); return; }
    if (W.lost || !W.n._sm || W.t > 260) { S().walk = null; if (alive(W.n) && !W.n.cuffed) SH().bad(1, "lost him", "Medical's still waiting on your man."); }
  }

  /* ==========================================================
     THE NEW MAN
     ========================================================== */
  function test() {
    if (HIT || TEST || JUMP) return again(test, 0.3);
    const q = P().pos;
    if (q.z < -6 || q.z > 52) return CBZ.clock.hour() < 15 ? again(test, 0.3) : undefined;        // it wants an audience
    const L = (CBZ.npcs || []).filter(function (n) { return able(n) && inYard(n) && D(n, { pos: q }) < 32; });
    const n = L.filter(function (o) { return nerve(o) > 0.55 && !o.isLeader; }).sort(function (a, b) { return (nerve(b) + (b.playerGrudge || 0) * 0.05) - (nerve(a) + (a.playerGrudge || 0) * 0.05); })[0]; if (!n) return;
    up(n); set(n, { k: "test" });
    TEST = { n: n, phase: "come", t: 0, asked: 0, crowd: L.filter(function (o) { return o !== n && D(o, n) < 14; }).slice(0, 5) };
  }
  // "Step back." Said once is a test; said twice is an answer.
  function stepBack(n) {
    const E = TEST; if (!E || E.n !== n || !SH().order(1.8)) return;
    SH().me(E.asked ? "I said step back." : pick(["Step back.", "Out of my way."]), 1.6); E.asked++;
    const guts = nerve(n) - word();
    later(0.8, function () {
      if (TEST !== E) return;
      if (E.asked >= 2 || guts < 0.62) {
        if (E.asked >= 3 && guts > 0.95) return swing(n);
        say(n, E.asked >= 2 ? pick(["Relax. I'm going.", "All right, officer."]) : pick(["Just saying hello.", "Easy, boss."]), 2.2);
        TEST = null; respect(1.5); SH().good(1, "stood up to him");
        const a = awayFrom(n.group.position, P().pos, 8); pose(n, null); set(n, { k: "clear", x: a.x, z: a.z });
        return;
      }
      say(n, pick(["Or what?", "Make me."]), 2); look(n, P(), 4);
      if (CBZ.npcStepBack && Math.random() < 0.3) CBZ.npcStepBack(n);
    });
  }
  function swing(n) { TEST = null; done(n); grudge(n, 6); n._brokenUpT = 0; if (CBZ.requestInmateHunt) CBZ.requestInmateHunt(n, 9, "own"); }

  /* ==========================================================
     THE JUMP
     ========================================================== */
  function maybeJump() {
    if (HIT || TEST || JUMP || S().phase !== "day" || T() < (S().jumpT || 0) || (CBZ.playerDowned && CBZ.playerDowned())) return;
    const q = P().pos, C = (CBZ.npcs || []).filter(function (n) { return able(n) && D(n, { pos: q }) < 26 && Math.abs((n.group.position.y || 0) - (q.y || 0)) < 1; });
    // one man with a real grievance, and whoever would go with him: his own car, or somebody else you have leaned on
    const A = C.filter(function (n) { return (n.playerGrudge || 0) >= 5; }).sort(function (a, b) { return b.playerGrudge - a.playerGrudge; })[0]; if (!A) return;
    const L = C.filter(function (n) { return n === A || (n.playerGrudge || 0) >= 3 || (car(n) === car(A) && nerve(n) > 0.6 && (n.playerGrudge || 0) >= 0.5); });
    if (L.length < 2 || badge(24)) return;                 // never in front of another officer
    // the angrier they are, and the less your word is worth, the sooner
    L.sort(function (a, b) { return (b.playerGrudge || 0) - (a.playerGrudge || 0); });
    const heat = L.slice(0, 3).reduce(function (s, n) { return s + (n.playerGrudge || 0); }, 0) / 24 - word();
    if (Math.random() > heat * 0.12) return;
    const front = L[1], back = [L[0]].concat(L.slice(2, 3));
    JUMP = { t: 0, K: { group: { position: q } }, front: front, back: back, r: 4.5 };
    up(front); set(front, { k: "screen", side: 1 });
    back.forEach(function (n, i) { up(n); set(n, { k: "lurk", side: i ? 1 : -1 }); });
    log.jumps++;
  }
  function jumpTick(dt) {
    const J = JUMP; if (!J) return;
    J.t += dt;
    const all = [J.front].concat(J.back), q = P().pos;
    const off = function () { JUMP = null; S().jumpT = T() + 60; all.forEach(function (n) { if (n._sm && (n._sm.k === "lurk" || n._sm.k === "screen")) done(n); }); };
    if (J.t > 34 || all.some(function (n) { return !alive(n) || n.cuffed || !n._sm; })) return off();
    // you turned round and looked at him, or somebody in uniform walked in
    if (J.back.some(function (n) { const y = CBZ.playerChar.group.rotation.y, p = n.group.position, dx = p.x - q.x, dz = p.z - q.z, L = Math.hypot(dx, dz) || 1; return L < 6 && (dx * Math.sin(y) + dz * Math.cos(y)) / L > 0.6; })) J.seen = (J.seen || 0) + dt; else J.seen = 0;
    if (J.seen > 1.6 || badge(20)) { J.back.forEach(function (n) { avert(n, 3); }); return off(); }
    if (J.t > 9) J.r = Math.max(1.5, J.r - dt * 0.8);
    if (J.r <= 1.6 && J.back.some(function (n) { return D(n, { pos: q }) < 2.3; })) {
      JUMP = null; S().jumpT = T() + 210;
      // he has had his piece of you: that settles some of it
      all.forEach(function (n) { done(n); grudge(n, -3); n._brokenUpT = 0; if (CBZ.requestInmateHunt) CBZ.requestInmateHunt(n, 12, "own"); n._psWhat = "jumping an officer"; n._psCaught = T() + 60; });
      log.landed++;
    }
  }
  // on the floor: whoever is nearest of them has a hand on your belt
  let wasDown = false;
  function downTick() {
    // he threw them, or fell with them, and you picked them up off the ground
    const E = CBZ.econ;
    if (S().stolen && E && E.hasItem && E.hasItem(KEYS)) { if (E.takeItem) E.takeItem(KEYS, 1); gotKeys(); }
    const d = !!(CBZ.playerDowned && CBZ.playerDowned());
    if (d && !wasDown && S().has && (S().has.keys || S().has.radio)) {
      const L = (CBZ.npcs || []).filter(function (n) { return alive(n) && inmate(n) && !n.cuffed && (n._psCaught != null || n.playerGrudge > 4 || n.jumpBlows > 0) && D(n, { pos: P().pos }) < 6; }).sort(function (a, b) { return D(a, { pos: P().pos }) - D(b, { pos: P().pos }); });
      if (L[0] && !badge(14)) { const n = L[0]; n.huntPlayer = 0; n._brokenUpT = 30; n.aiState = "wander"; set(n, { k: "rob" }); }
    }
    if (!d && wasDown && S().stolen && !S().stolen.told) { S().stolen.told = true; SH().bad(3, "keys", null); later(3, function () { const g2 = nearGuard({ pos: P().pos }, 90); if (g2) say(g2, "Where are your keys?", 2.6); }); }
    wasDown = d;
  }

  /* ==========================================================
     YOUR HANDS ON THEM (systems/combat.js, every blow you land; entities/ai.js,
     a man who reports it and a man who dies of it)
     ========================================================== */
  const hostile = (n) => !!(n._shankOut || (n.huntPlayer || 0) > 0 || (n.aiState === "fight" && n.foe) || (n._sm && (n._sm.k === "bolt" || n._sm.k === "run" || n._sm.k === "stalk")));
  const beaten = (n) => (n._psBeat && T() - n._psBeat.t < 25 ? n._psBeat : null);
  const given = (n) => n.ko > 0 || n.cuffed || (n.char && (n.char.handsUp || n.char.surrender)) || n._ocT > 0 || (n._sm && n._sm.k === "spent");
  // a gun or a blade wants more than a fist does: he has steel, he is on you,
  // he is about to cut somebody, or he is on his way over the wire
  const deadly = (n) => !!(n._shankOut || (n.huntPlayer || 0) > 0 || (n._sm && (n._sm.k === "stalk" || (n._sm.k === "run" && SH().hunting()))));
  function force(a, blade, why) {
    if (!live() || S().over || !a || a.dead) return;
    if (a.kind === "guard" || a.kind === "warden") return onStaff(a, blade);
    if (!inmate(a)) return;
    let F = beaten(a);
    // (he is fighting back by now: that does not make it his fight)
    if (!F && !given(a) && (why || (blade ? deadly(a) : hostile(a)))) { a._psFair = T(); return; }
    const first = !F;
    if (first) F = a._psBeat = { t: 0, n: 0, seen: false, told: false, wink: null };
    F.t = T(); F.n++;
    grudge(a, first ? 3 : 0.5);
    if (first) {
      respect(-0.8);
      (CBZ.npcs || []).forEach(function (o) { if (o !== a && alive(o) && inmate(o) && car(o) === car(a) && D(o, a) < 12) { grudge(o, 1); look(o, P(), 3); } });
      later(16, function () { hurt(a); });
    }
    if (F.seen) return;
    const g2 = badge(18, F.wink); if (!g2) return;
    if (g2.corrupt) { F.wink = g2; later(1.5, function () { if (alive(g2)) say(g2, pick(["I didn't see nothing.", "He fell. Right?"]), 2.2); }); return; }
    F.seen = true; mark(2);
    const over = given(a);
    later(0.7, function () {
      if (!alive(g2)) return;
      if (g2.towerPost) { SH().radioIn("Tower. I see you. Walk away from him."); return; }
      say(g2, over ? pick(["He's done! Get off him!", "He gave up! Back off!"]) : pick(["Hey! That's enough!", "Enough! Walk away from him."]), 2.2);
    });
    if (g2.towerPost || g2._yardCase || g2._escort) return;
    if (SH().job(g2) === "partner") { later(3.2, function () { if (SH().job(g2) === "partner") { say(g2, "I'm not standing next to this.", 2.2); SH().release(g2); } }); return; }
    if (!g2._job || g2._job.soft) SH().errand(g2, "backup", { x: P().pos.x, z: P().pos.z });
  }
  // your sidearm went off (systems/detection.js, every shot, hit or miss)
  function shot() {
    if (!live() || S().over) return;
    const st = S(), q = P().pos, again = st.shotT != null && T() - st.shotT < 20;
    st.shotT = T(); if (again) return;
    const cause = (CBZ.npcs || []).some(function (n) { return n.group && !n.dead && inmate(n) && hostile(n) && D(n, { pos: q }) < 45; });
    if (!cause) SH().bad(2, "shot");
    if (CBZ.lockdown) CBZ.lockdown.begin("gun", { hunt: false, max: 35 });
    later(2.2, function () { if (!S().over && !S().call) SH().ring({ line: "Shots fired, " + SH().zone(q.x, q.z) + ". Ground tier, was that you?" }); });
  }
  function mark(n) { S().hist.hands++; SH().bad(n, "hands"); }
  // he walked up to an officer and said it (entities/ai.js playerReported)
  function complaint(n, g2) {
    if (!live() || S().over) return;
    let who = null;
    (CBZ.npcs || []).forEach(function (o) { const F = o._psBeat; if (F && !F.told && T() - F.t < 160 && (!who || F.t > who._psBeat.t)) who = o; });
    if (!who) { if (alive(g2)) later(1.9, function () { if (alive(g2)) say(g2, pick(["I was watching. Go sit down.", "That's not how I saw it."]), 2.4); }); return; }
    const F = who._psBeat; F.told = true;
    if (F.seen) return;                                    // somebody in uniform wrote it down already
    mark(1);
    later(6, function () { SH().radioIn(who === n ? SH().name(n) + " says you hit him, ground tier." : "Ground tier. A man here says you hit " + SH().name(who) + "."); });
  }
  function onStaff(a, blade) {
    const st = S(), h = st.hitStaff;
    if (h && T() - h.t < 2.5 && !blade) return;            // the same swing
    st.hitStaff = { t: T() };
    if (h || blade || a.kind === "warden") return SH().takeYou(null);
    st.hist.staff = true; SH().bad(3, "hands");
    later(0.9, function () {
      if (a.dead || a.ko > 0) return SH().takeYou(null, pick(["You put him on the floor?", "What did you do?"]));
      say(a, pick(["What is wrong with you?", "You lost your mind?"]), 2.4);
      if (CBZ.guardLookAt) CBZ.guardLookAt(a, P().pos.x, P().pos.z);
    });
  }
  // a man you killed (entities/ai.js kill, before it wipes what he was doing)
  function killedByYou(v) {
    if (!live() || S().over) return;
    if (v.kind === "guard" || v.kind === "warden") return SH().takeYou(null);
    if (!inmate(v)) return;
    const st = S(), just = !v._psBeat && (hostile(v) || (v._psFair != null && T() - v._psFair < 15)), p = v.group.position, z = SH().zone(p.x, p.z), g2 = badge(26);
    st.hist.lost++;
    if (CBZ.lockdown) CBZ.lockdown.begin("killing", { hunt: false, max: 40 });
    if (just) {
      SH().bad(1, "death");
      later(2.4, function () { SH().radioIn(g2 ? "I saw it. Step back from him. Medical's coming." : "Man down, " + z + ". Ground tier, stay with him."); });
      return;
    }
    if (g2 && !g2.corrupt) { later(1.2, function () { SH().takeYou(g2, "What did you do?"); }); return; }
    SH().bad(4, "death", "Man down, " + z + ". Who's there?");
    // nobody in uniform saw it. Somebody else did, and it takes him a while
    const w = company(v); if (!w) return;
    look(w, p, 5);
    later(38 + Math.random() * 25, function () { if (alive(w)) SH().takeYou(null, "Somebody saw you with him."); });
  }

  /* ==========================================================
     THE TIP
     ========================================================== */
  const rat = (n) => (per(n).snitch != null ? per(n).snitch : 0.3) + (1 - (per(n).loyalty != null ? per(n).loyalty : 0.5)) * 0.4 + (n._psSoft ? 0.3 : 0) - (n.playerGrudge || 0) * 0.08 - (n.isLeader ? 1 : 0) + word() + Math.random() * 0.25;
  function informant() {
    if (TIP) return;
    const q = { pos: P().pos }, L = (CBZ.npcs || []).filter(function (n) { return able(n) && D(n, q) < 45 && (n.group.position.y || 0) < 1; });
    const n = L.sort(function (a, b) { return rat(b) - rat(a); })[0]; if (!n) return;
    // who took your keys comes before anything else he could sell you
    let about = S().stolen && alive(S().stolen.n) ? S().stolen.n : HIT && HIT.K !== n ? HIT.K : null, truth = true;
    if (!about) {
      const C = (CBZ.npcs || []).filter(function (o) { return o !== n && alive(o) && inmate(o) && car(o) !== car(n) && SH().carried(o).length; });
      C.sort(function (a, b) { return (steel(b) ? 1 : 0) - (steel(a) ? 1 : 0) + (Math.random() - 0.5); }); about = C[0] || null;
      // he is using you: a man he has a beef with, who has nothing on him
      const foe = (n._beef || []).map(function (b) { return b.who; }).filter(function (o) { return alive(o) && !SH().carried(o).length; })[0];
      if (foe && Math.random() < 0.45) { about = foe; truth = false; }
    }
    if (!about) return;
    up(n);
    TIP = { n: n, about: about, truth: truth, phase: "come", t: 0, price: Math.random() < 0.5 ? 2 + ((greed(n) * 4) | 0) : 0 };
    set(n, { k: "tell" });
  }
  function hear(n) {
    const t = TIP; if (!t || t.n !== n) return;
    if (t.price > 0) {
      if ((CBZ.game.cigs || 0) < t.price) n._psOwed = true;       // no smokes on you: then it is a favor, and he will want it back
      else if (CBZ.econ && CBZ.econ.addCigs) CBZ.econ.addCigs(-t.price);
      if (!n._psOwed) { const a = P().pos, b = n.group.position; hand2(P(), n, "Cigarette Carton", { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }); }
    }
    const o = t.about, it = SH().carried(o)[0], nm = SH().name(o), H = HIT;
    const line = it === KEYS ? nm + "'s got your keys." : H && H.K === o ? nm + "'s about to stick " + SH().name(H.V) + "." : t.truth && it ? nm + "'s holding. " + (isBlade(it) ? "A blade." : "Check him.") : nm + "'s holding. Check him.";
    pose(n, "huddle"); say(n, line, 3.6);
    o._tipped = T() + 200; t.phase = "said"; TIP = null; log.tips++;
    // seen talking to you: that costs him, not you
    const w = company(n); if (w) { const b = w._beef || (w._beef = []); b.push({ who: n, w: 5 }); look(w, n.group.position, 4); }
    if (n._psOwed && t.price > 0) later(3.8, function () { if (alive(n)) say(n, "You owe me one, boss.", 2); });
    const a = awayFrom(n.group.position, P().pos, 12); later(4.4, function () { if (alive(n) && !n.cuffed) { pose(n, null); set(n, { k: "clear", x: a.x, z: a.z }); } });
    set(n, { k: "clear", x: n.group.position.x, z: n.group.position.z });
  }
  function brush(n) { if (TIP && TIP.n === n) TIP = null; SH().me("Not now.", 1.4); done(n); }

  /* ==========================================================
     HIS CARD (systems/interact.js asks; three rows at most)
     ========================================================== */
  // (a man you have just been through is not offered again while the answer is still warm)
  function verbs(a, base) {
    if (!live()) return null;
    const L = rows(a, base);
    return a._psEmpty != null && T() - a._psEmpty < 25 ? (L || base).filter(function (v) { return v !== "search"; }) : L;
  }
  function rows(a, base) {
    const m = a._sm, f = found(a);
    if (f && f.items.length) return a.cuffed || !(f.offer > 0) ? ["ps:take", "ps:write", "ps:go"] : ["ps:take", "ps:write", "ps:bribe"];
    if (m && m.k === "held") return ["ps:write", "ps:go"];
    if (m && m.k === "tell" && TIP && TIP.n === a && TIP.phase === "talk") return ["ps:hear", "ps:brush"];
    if (m && m.k === "test" && TEST && TEST.phase === "stand") return ["ps:step", "ps:write", "search"];
    if (a.cuffed) return caught(a) ? ["search", "ps:write", "uncuff"] : null;
    if (a._ocT > 0) return base.indexOf("detain") >= 0 ? ["detain", "search", "ps:write"] : ["search", "ps:write"];
    if (m && (m.k === "bolt" || m.k === "run")) return S().has.spray > 0 ? ["ps:spray"] : [];      // nobody is patted down at a run
    const can = S().has.spray > 0, hostile = a._shankOut || (a.huntPlayer || 0) > 0 || (a.aiState === "fight" && a.foe) || (m && m.k === "stalk");
    if (hostile && can) return [a._shankOut ? "odrop" : "oback", "ps:spray", base.indexOf("detain") >= 0 ? "detain" : "search"];
    if (m && m.k === "spent") return base.indexOf("detain") >= 0 ? ["detain", "search", "ps:write"] : ["search", "ps:write"];
    if (m && (m.k === "gather" || m.k === "screen")) return ["ps:spread", "search"];
    if (caught(a)) return base.slice(0, 2).concat(["ps:write"]);
    return null;
  }
  // the people you work with: one of them may walk with you a while
  function staff(a) {
    if (!live()) return null;
    if (a.kind === "warden") return CBZ.warden && CBZ.warden.verbs ? CBZ.warden.verbs(a) : null;
    if (a === S().sgt || a.towerPost || S().phase !== "day") return null;
    if (SH().job(a) === "partner") return ["ps:back"];
    return SH().partner() || SH().job(a) ? null : ["ps:with"];
  }
  function words() {
    const V = CBZ.prisonVerbTable; if (!V) return false; if (V["ps:take"]) return true;
    const ok = { ok: true, msg: "" }, add = function (id, label, fn, sub) { V[id] = { label: label, fn: function (a) { fn(a); return ok; }, sub: sub }; };
    add("ps:take", "Take", takeIt, function (a) { const f = found(a); return (f && f.items[0]) || ""; });
    add("ps:write", "Write him up", write);
    add("ps:bribe", "Take his smokes", bribe, function (a) { return a._sm && a._sm.offer ? String(a._sm.offer) : ""; });
    add("ps:go", "Let it go", letGo);
    add("ps:spray", "Spray", spray, function () { return String(S().has.spray); });
    add("ps:spread", "Break it up", spread);
    add("ps:step", "Step back", stepBack);
    add("ps:hear", "Listen", hear, function () { return TIP && TIP.price && (CBZ.game.cigs || 0) >= TIP.price ? String(TIP.price) : ""; });
    add("ps:brush", "Not now", brush);
    add("ps:with", "Walk with me", function (a) { SH().askAlong(a); });
    add("ps:back", "Send him back", function (a) { SH().sendBack(a); });
    return true;
  }

  /* ---------------- what their bodies do ---------------- */
  const damp = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt));
  const PS = CBZ.charPoses || (CBZ.charPoses = {});
  function two(ch, dt, lx, lz, rx, rz, el, er, r) {
    const p = ch.parts || {}, J = ch.low || {};
    if (p.la) { p.la.rotation.x = damp(p.la.rotation.x, lx, r, dt); p.la.rotation.z = damp(p.la.rotation.z, lz, r, dt); }
    if (p.ra) { p.ra.rotation.x = damp(p.ra.rotation.x, rx, r, dt); p.ra.rotation.z = damp(p.ra.rotation.z, rz, r, dt); }
    if (J.la) J.la.rotation.x = damp(J.la.rotation.x, Math.min(0, el), r, dt);
    if (J.ra) J.ra.rotation.x = damp(J.ra.rotation.x, Math.min(0, er), r, dt);
  }
  // hands on the back of his head, elbows out: found with something on him
  PS.headHands = function (ch, dt) {
    const s = Math.sin((ch.breath || 0) * 1.1);
    two(ch, dt, -2.28, 0.78 + 0.02 * s, -2.28, -0.78 - 0.02 * s, -2.0, -2.0, 8);
    if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x, 0.2, 6, dt);
  };
  // down behind something, small, listening
  PS.layLow = function (ch, dt) {
    const s = Math.sin((ch.breath || 0) * 1.6);
    two(ch, dt, -0.72 + 0.02 * s, -0.12, -0.80, 0.14, -1.2, -0.9, 7);
    if (ch.body) { ch.lean = damp(ch.lean || 0, 0.42, 6, dt); ch.body.rotation.x = ch.lean; }
    if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x, -0.26, 6, dt);
  };
  PS.layLow.crouch = true;                 // his legs fold under him (character.js reads it)
  // winded: hands on his knees, back heaving
  PS.spent = function (ch, dt) {
    const s = Math.sin((ch.breath || 0) * 3.4);
    two(ch, dt, -0.92, 0.10, -0.92, -0.10, -0.12, -0.12, 9);
    if (ch.body) { ch.lean = damp(ch.lean || 0, 0.78 + 0.05 * s, 8, dt); ch.body.rotation.x = ch.lean; }
    if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x, -0.22, 7, dt);
  };
  // the huddle: shoulders in, chin down, hands low in front of him
  PS.huddle = function (ch, dt) {
    const s = Math.sin((ch.breath || 0) * 0.9 + (ch.phase || 0));
    two(ch, dt, -0.34 + 0.03 * s, -0.16, -0.40 - 0.03 * s, 0.18, -1.02, -1.12, 6);
    if (ch.body) { ch.lean = damp(ch.lean || 0, 0.13, 5, dt); ch.body.rotation.x = ch.lean; }
    if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x, 0.16, 5, dt);
  };

  const log = { brews: 0, broke: 0, stabs: 0, lost: 0, tips: 0, jumps: 0, landed: 0 };
  let ok1 = false, ok2 = false, jumpT = 0;
  CBZ.onUpdate(39.96, function (dt) {
    if (!ok1) ok1 = wrap(); if (!ok2) ok2 = words();
    if (!live()) { wasDown = false; return; }
    hitTick(dt); jumpTick(dt); walkTick(dt); downTick();
    if ((jumpT -= dt) < 0) { jumpT = 4; maybeJump(); }
  });

  CBZ.prisonShiftMen = {
    KEYS: KEYS, set: set, done: done, brew: brew, informant: informant, test: test, verbs: verbs, staff: staff, search: search, take: takeIt, write: write, bribe: bribe, letGo: letGo, spray: spray, burned: burned, gotKeys: gotKeys,
    spread: spread, stepBack: stepBack, hear: hear, think: think, order: order, hurt: hurt, force: force, shot: shot, complaint: complaint, killed: killedByYou, log: log,
    hit: function () { return HIT; }, tip: function () { return TIP; }, tester: function () { return TEST; }, jump: function () { return JUMP; },
    // the man worth watching: whoever is carrying steel, the boldest first
    watch: function () { const C = (CBZ.npcs || []).filter(function (n) { return alive(n) && inmate(n) && steel(n) && n.data && !/^an? /.test(n.data.name || ""); }); C.sort(function (a, b) { return nerve(b) - nerve(a); }); return C[0] || null; },
    reset: function (keep) {
      HIT = TIP = TEST = JUMP = null; wasDown = false;
      (CBZ.npcs || []).forEach(function (n) {
        if (n._sm) done(n); if (n._smPose) pose(n, null);
        n._psCaught = null; n._psWhat = null; n._tipped = 0; n._found = null; n._psEmpty = null; n._psBeat = null; n._psFair = null;
        if (n.loadout && n.loadout.items) { const i = n.loadout.items.indexOf(KEYS); if (i >= 0) n.loadout.items.splice(i, 1); }
        if (!keep) { n._tickets = 0; n._psSoft = false; n._psClean = 0; n._psBought = 0; n._psOwed = false; }
      });
    },
    audit: function () { return { log: log, respect: S().respect, hit: HIT ? { phase: HIT.phase, K: SH().name(HIT.K), V: SH().name(HIT.V), mates: HIT.L.length, st: +HIT.st.toFixed(1), near: +HIT.near.toFixed(1), passed: !!HIT.passed } : null, tip: TIP ? { phase: TIP.phase, n: SH().name(TIP.n), about: SH().name(TIP.about), truth: TIP.truth } : null, test: TEST ? TEST.phase : null, jump: !!JUMP }; },
  };
})();
