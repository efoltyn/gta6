/* ============================================================
   systems/facial.js — EVERY HUMAN FACE ALIVE, AND CHEAP.

   The face itself is made by entities/faces.js, worn by entities/character.js
   and posed ONLY through CBZ.human.facePose(rig, pose) / faceLod(rig, near) /
   faceMid(rig, mid). This file decides WHAT the face does:

     • TIER — every rig makeCharacter builds registers here
       (CBZ.faceRegister), and is judged by ONE number: how many pixels tall
       his head is on the screen that draws him (rigHeadPx, below). While a
       head is MID_ON or taller it is his OWN, with eyes, brows, lashes and a
       mouth that move; down to NEAR_PX a crowd's head with a crowd's eyes; under
       that, where a whole eye is one pixel, the FAR one with nothing on it. A lens, a big screen or a
       photograph asks for more pixels and so gets more real heads; a distance
       in metres (it was 16-19) knew nothing about any of them, and put blank
       eyes on people a zoomed camera had at arm's length.
       Heads LIVE_PX and up are animated every frame, smaller ones every 4th.
     • BLINKS at human intervals (~every 2.5-6 s; quicker while talking,
       rarer when staring in fear or anger), a fast close and a slower open,
       the occasional double blink, and a blink on a big gaze shift.
     • GAZE — the eyeballs turn to what the person is looking at: the man
       they are fighting, what they are running from, whoever is talking
       near them (over-head speech lines, systems/speech.js), the player when
       he walks up in front of them, else idle glances. Eyes lead, the head
       follows (an additive neck offset, backed out every frame so it never
       feeds animChar's damp), small micro-saccades keep a stare alive, the
       lids follow the eye up and down.
     • EXPRESSION — a mood read off the actor and the rig:
         dead                 the jaw dropped; four in ten with their eyes shut, the rest half open or staring at nothing
         knocked out          eyes shut, jaw slack
         wounded and awake    it comes in waves: teeth clenched and eyes shut on it, then he pants and looks at the hole
         thrown, alive        a scream
         asleep               eyes shut, mouth closed
         hit / falling        a grimace: eyes squeezed, teeth clenched, brows down
         afraid / fleeing     eyes wide, brows up, lips pulled back, mouth open
         fighting / hunting   a squint, brows down, lips pressed (a snarl when
                              throwing a punch or shouting)
         friendly / chatting  a smile that reaches the eyes
     • MOUTH — shut by default. It opens in time with the words of the
       person's live speech line (vowels open, m/b/p close, pauses on
       punctuation); a socialising pair with no line on screen murmurs in
       bursts.

   CBZ.faceMood(rig, mood, k, ms) lets a system force a mood for a while
   (reactions.js: the terrified stare at gunpoint).

   rig.faceCamera (an Object3D, a camera): a face that is FILMED: the eyes go
   to that lens. city/newsstudio.js's anchor reads the news this way.

   Runs LATE (88) so animChar has posed the neck this frame. No per-frame
   allocation in the hot loop.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || typeof THREE === "undefined") return;

  const HEAD_M = 0.24;                              // chin to crown, as drawn
  const NEAR_PX = 7.5, FAR_PX = 6.2;                 // the real head from this tall; the light one under that (hysteresis)
  // the real head on fewer lines (character.js faceMid), as big as he is to the eye
  const MID_ON = CBZ.deviceClass === "phone" ? 26 : 27, MID_OFF = MID_ON + 4;
  const HAIR_ON = 52, HAIR_OFF = 58;                // under this tall his hair and beard are the middle tier's (character.js hairTier)
  const LIVE_PX = 14;                               // blinks and gaze every frame from this tall
  const TRACK_DIST = 8;                             // the player is "noticed" inside this
  const SPEAK_RATE = 14;                            // characters per second of a spoken line

  const rigs = [];
  let frame = 0;

  function damp(cur, target, rate, dt) { return cur + (target - cur) * (1 - Math.exp(-rate * dt)); }
  const HU = () => CBZ.human;

  // ---- registry -------------------------------------------------------------
  function register(rig) {
    if (!rig || rig._faceReg || !rig.faceRest || !rig.faceRest.v2) return;
    rig._faceReg = true;
    rig._faceOrphan = 0;
    rigs.push(rig);
  }
  CBZ.faceRegister = register;
  /* WHO IS OFF THE SCENE IS NOT HELD HERE. A body that slept is taken apart and made again on waking, and each time another is made
     beside it to compare with (city/peds.js): this list kept all three, whole, for eight to twelve seconds after nobody else did,
     and on a walk that was six hundred bodies of fifty nodes each, 35 MB (24 Dec 2026). They are remembered weakly now, and one
     that comes back into the scene is taken up again within half a second. */
  CBZ.faceForget = function (rig) {
    if (!rig) return;
    // Only permanent removal cancels preparation. A temporarily hidden
    // actor must keep the face being built for the approaching camera.
    const job = rig._faceJob;
    if (job) {
      const it = job.it;
      job.drop();
      rig._faceJob = null;
      rig._faceNext = false;
      if (!job.busy) it?.return?.();
    }
    const i = rig._faceReg ? rigs.indexOf(rig) : -1;
    if (i < 0) return;
    releaseNeck(rig);
    rig._faceReg = false;
    rig._fa = null;
    rigs[i] = rigs[rigs.length - 1];
    rigs.pop();
  };
  const away = [], WEAK = typeof WeakRef === "function";
  function comeBack() {
    let n = 0;
    for (let i = 0; i < away.length; i++) {
      const rig = away[i].deref(); if (!rig || rig._faceReg) continue;
      if (rig.group && rig.group.parent) register(rig); else away[n++] = away[i];
    }
    away.length = n;
  }
  // rigs built before this file loaded, and the actor behind each rig
  function sweepActors() {
    const lists = [CBZ.guards, CBZ.npcs, CBZ.cityPeds, CBZ.cityCops, CBZ.cityMedics, CBZ.bots];
    for (let l = 0; l < lists.length; l++) {
      const L = lists[l];
      if (!L) continue;
      for (let i = 0; i < L.length; i++) {
        const a = L[i], ch = a && a.char;
        if (!ch || !ch.faceRest) continue;
        if (ch._faceActor !== a) ch._faceActor = a;
        if (!ch._faceReg) register(ch);
      }
    }
    const pc = CBZ.playerChar;
    if (pc && pc.faceRest) { pc._faceActor = CBZ.player || null; pc._facePlayer = true; if (!pc._faceReg) register(pc); }
  }

  CBZ.faceMood = function (rig, mood, k, ms) {
    if (!rig) return false;
    const o = rig._faceOv || (rig._faceOv = { mood: "n", k: 1, until: 0 });
    o.mood = mood; o.k = k == null ? 1 : k; o.until = (CBZ.now || 0) + (ms || 250);
    return true;
  };

  // ---- the mood ---------------------------------------------------------------
  /* HOW MUCH IT HURTS HIM, 0..1: the holes he still bleeds from (systems/vitals.js), a leg that will not carry him, a
     man on the ground and awake. (He held his open belly with the face of a man who waits for a bus.) */
  let _pain = 0;
  function painOf(rig, V) {
    if (V.critical) return 1;
    const H = rig._hurt; let k = H && H.on ? Math.max(H.gut, H.chest, 0.75 * Math.max(H.armL, H.armR), 0.6 * H.flinch) : 0;
    const B = V.bleeds; if (B) for (let i = 0; i < B.length; i++) { const b = B[i]; if (!(b.band >= 0.5) && !b.closed && (b.zone === "legL" || b.zone === "legR")) k = Math.max(k, Math.min(0.8, 0.35 + b.rate * 60)); }
    return k > 1 ? 1 : k;
  }
  function moodOf(rig, a, now) {
    const ov = rig._faceOv;
    if (ov && now < ov.until) return ov.mood;
    _pain = 0;
    if (a) {
      if (a.dead || a.health === 0) return "dead";
      const V = CBZ.vitals && CBZ.vitals.peek ? CBZ.vitals.peek(a) : null;
      if (V && !V.dead) {
        if (V.koT > 0 || V.collapsed) return "out";
        if (a._ragSlot != null && !(CBZ.ragdollStill && CBZ.ragdollStill(a))) return "scream";
        _pain = painOf(rig, V); if (V.critical) return "pain";                 // (down and awake: he has a.ko too, and is not out)
      }
      if (a.ko > 0 || a.knockedOut || a.ragdoll === true || a.unconscious) return "out";
      if (a.asleep || a._propLie || a.sleeping) return "sleep";
    }
    if (rig.hitReact && rig.hitReact.on) return "hurt";
    if (rig.fall && rig.fall.on) { if (!(rig.fall.t > 1.1)) return "hurt"; _pain = Math.max(_pain, 0.6); }      // (the blow of the ground, and then what it did)
    if (_pain > 0.12) return "pain";
    if (a) {
      if (a.state === "flee" || a.aiState === "flee" || a.state === "surrender" || a.mood === "flee" ||
          a.panic > 0 || a.fear > 4 || a.fleeT > 0 || a.cowering) return "fear";
      if (a.state === "fight" || a.aiState === "fight" || a.aiState === "attack" || a.state === "confront" ||
          a.mood === "hunt" || a.rage || a.hunt > 0 || a.huntPlayer > 0) return "angry";
    }
    if (rig.punchT > 0 || rig.kickT > 0) return "angry";
    if (a && (a.aiState === "socialize" || a.state === "chat" || a.friendly === true)) return "smile";
    return (rig.faceRest && rig.faceRest.mood) || "n";                    // (what his life left on it: city/outfits.js)
  }
  // per mood: lidU (+ squint / - wide), lidL (+ raise), closed 0..1, brow key,
  // browY, mouth shape, resting lip gap, blink interval scale, can it look?
  const MOODS = {
    n:     { lidU: 0,     lidL: 0,     closed: 0, brow: "n", browY: 0,      mouth: "n",       open: 0,     blink: 1.0, look: true },
    smile: { lidU: 0.04,  lidL: 0.10,  closed: 0, brow: "n", browY: 0.003,  mouth: "smile",   open: 0,     blink: 1.0, look: true },
    hard:  { lidU: 0.13,  lidL: 0.08,  closed: 0, brow: "a", browY: -0.005, mouth: "down",    open: 0,     blink: 1.5, look: true },
    worn:  { lidU: 0.05,  lidL: 0.05,  closed: 0, brow: "f", browY: -0.002, mouth: "down",    open: 0,     blink: 0.8, look: true },
    stern: { lidU: 0.09,  lidL: 0.05,  closed: 0, brow: "a", browY: -0.005, mouth: "n",       open: 0,     blink: 1.2, look: true },
    grief: { lidU: 0.16,  lidL: 0.10,  closed: 0, brow: "f", browY: 0.004,  mouth: "n",       open: 0.003, blink: 0.7, look: true },
    angry: { lidU: 0.17,  lidL: 0.13,  closed: 0, brow: "a", browY: -0.010, mouth: "n",       open: 0,     blink: 1.6, look: true },
    fear:  { lidU: -0.22, lidL: -0.04, closed: 0, brow: "f", browY: 0.013,  mouth: "fear",    open: 0.012, blink: 2.0, look: true },
    hurt:  { lidU: 0.30,  lidL: 0.20,  closed: 0.7, brow: "a", browY: -0.009, mouth: "grimace", open: 0.007, blink: 9, look: false },
    pain:  { lidU: 0.10,  lidL: 0.10,  closed: 0, brow: "f", browY: 0.008,  mouth: "n",       open: 0.006, blink: 1.3, look: true },
    scream: { lidU: -0.20, lidL: 0.02, closed: 0, brow: "f", browY: 0.012,  mouth: "fear",    open: 0.044, blink: 3, look: false },
    dead:  { lidU: 0,     lidL: 0,     closed: 1, brow: "n", browY: -0.002, mouth: "n",       open: 0.014, blink: 99, look: false },
    out:   { lidU: 0,     lidL: 0,     closed: 1, brow: "n", browY: -0.003, mouth: "n",       open: 0.022, blink: 99, look: false },
    sleep: { lidU: 0,     lidL: 0,     closed: 1, brow: "n", browY: 0,      mouth: "n",       open: 0.003, blink: 99, look: false },
  };

  // ---- where things are ----------------------------------------------------------
  const _m = new THREE.Matrix4(), _v = new THREE.Vector3();
  // a world point for a look target (an actor, a rig, a point), written into out
  function headPoint(x, out) {
    if (!x) return false;
    // the player seen from his own eyes: look into the lens (eye contact)
    if (x === CBZ.player && CBZ.camera && x.pos) {
      const e = CBZ.camera.matrixWorld.elements, dx = e[12] - x.pos.x, dz = e[14] - x.pos.z;
      if (dx * dx + dz * dz < 0.8) { out.set(e[12], e[13], e[14]); return true; }
    }
    const ch = x.char || (x.faceRest ? x : null) || (x === CBZ.player ? CBZ.playerChar : null);
    const h = ch && ch.head;
    if (h && h.matrixWorld) {
      const e = h.matrixWorld.elements;
      if (e[15] === 1 && (e[12] !== 0 || e[13] !== 0 || e[14] !== 0)) { out.set(e[12], e[13], e[14]); return true; }
    }
    const p = (x.group && x.group.position) || x.pos || (x.isVector3 ? x : null);
    if (!p) return false;
    out.set(p.x, (p.y || 0) + 1.6, p.z);
    return true;
  }
  function rigPos(rig) { const e = rig.group.matrixWorld.elements; _v.set(e[12], e[13], e[14]); return _v; }

  // ---- speech ---------------------------------------------------------------------
  // how open the mouth is on the character being spoken right now (0..1), or -1
  // when the line has been said
  let _round = 0;
  function speechOpen(say, now) {
    const t = (now - say.t0) / 1000;
    if (t < 0) return 0;
    const f = t * (say.rate || SPEAK_RATE), i = f | 0, txt = say.text;
    if (i >= txt.length) return -1;
    const k = txt.charCodeAt(i) | 32;
    _round = k === 111 ? 0.75 : k === 117 || k === 119 ? 1 : k === 114 ? 0.35 : 0;      // (o, u and w are said with the lips drawn together)
    let v;
    if (k === 97) v = 1;                                   // a
    else if (k === 111) v = 0.85;                          // o
    else if (k === 101) v = 0.7;                           // e
    else if (k === 117 || k === 119) v = 0.5;              // u w
    else if (k === 105 || k === 121) v = 0.55;             // i y
    else if (k === 109 || k === 98 || k === 112) v = 0;    // m b p: lips together
    else if (k === 102 || k === 118) v = 0.12;             // f v
    else if (k >= 97 && k <= 122) v = 0.3;                 // any other consonant
    else if (k === 32) v = 0.08;                           // a breath between words
    else v = 0;                                            // punctuation: a pause
    // shape inside the syllable so it is never a square wave
    return v * (0.75 + 0.25 * Math.sin((f - i) * Math.PI));
  }

  // ---- per-rig state -------------------------------------------------------------
  function stateOf(rig, now) {
    let s = rig._fa;
    if (s && s.v2) return s;
    s = rig._fa = {
      v2: true,
      blinkT: -1, blinkDur: 0.2, nextBlink: now + 500 + Math.random() * 3500,
      lidU: 0, lidL: 0, closed: 0, browY: 0, open: 0,
      yaw: 0, pitch: 0, verge: 0, sYaw: 0, sPitch: 0, nextSacc: now + Math.random() * 1500,
      tgt: new THREE.Vector3(), hasTgt: false, nextPick: 0, look: 0, lastMood: "n",
      idleYaw: 0, idlePitch: 0, sawAt: 0,
      addYaw: 0, addPitch: 0, gx: 0, gy: 0, gz: 0,      // (what the look adds to the neck, and what the words do)
      murmur: Math.random() * 6.28, murOn: false, murT: now + Math.random() * 3000,
      seed: Math.random(), end: null,                   // (his own time between two pangs; and the face he died with)
      pose: { blink: 0, lidU: 0, lidL: 0, yaw: 0, pitch: 0, verge: 0, open: 0, mouth: "n", brow: "n", browY: 0 },
    };
    return s;
  }

  function isSpeaking(rig, now) { const s = rig._say; return !!(s && now - s.t0 < s.text.length / (s.rate || SPEAK_RATE) * 1000 + 150); }
  // the sentence he is in: { at, kind }, or null; and since when (seconds)
  let _since = 0;
  function saying(rig, now) {
    const s = rig._say; if (!s || !s.parts || !isSpeaking(rig, now)) return null;
    const f = (now - s.t0) / 1000 * s.rate; let q = s.parts[0]; for (let i = 1; i < s.parts.length; i++) if (s.parts[i].at <= f) q = s.parts[i];
    _since = (f - q.at) / s.rate; return q;
  }
  CBZ.saying = function (rig) { const q = saying(rig, CBZ.now || 0); return q ? { kind: q.kind, at: q.at, t: _since } : null; };
  // WHAT HE SAYS SHOWS IN HIS FACE, unless he is in the middle of something worse
  const SAY_MOOD = { offer: "smile", greet: "smile", thanks: "smile", threaten: "angry", grieve: "grief", stop: "stern", refuse: "stern" };

  function bumpedBy(rig) { const T = rig._jos; return !!(T && T.on && T.look > 0 && T.t > T.lookAt && T.by); }
  // what is this person looking at? writes st.tgt, returns true, or false for "nothing"
  function pickTarget(rig, a, st, mood, now) {
    // a face on camera plays to its lens: eye contact, whatever else is near
    const lens = rig.faceCamera;
    if (lens && lens.matrixWorld) {
      const e = lens.matrixWorld.elements;
      st.tgt.set(e[12], e[13], e[14]);
      return true;
    }
    // whoever has just knocked into him, before anybody (entities/jostle.js)
    if (bumpedBy(rig) && headPoint(rig._jos.by, st.tgt)) return true;
    // the fight / the threat
    if (a && (mood === "angry" || mood === "fear")) {
      const foe = a.rage || a.foe || a.attacker || a.threat || a.mem;
      if (foe && typeof foe === "object" && headPoint(foe, st.tgt)) return true;
      if (a.hunt > 0 || a.huntPlayer > 0 || a.alarmed > 0 || mood === "fear") {
        if (CBZ.player && headPoint(CBZ.player, st.tgt)) return true;
      }
    }
    // whom he is talking to, and a moment longer: he wants to see how it is taken
    const own = rig._say;
    if (own && own.to && now - own.t0 < own.ms + 1600 && headPoint(own.to, st.tgt)) return true;
    const me = rigPos(rig), mx = me.x, mz = me.z;
    // a voice nearby: people look at whoever is talking
    const sp = CBZ.speech && CBZ.speech.speakers ? CBZ.speech.speakers() : null;
    if (sp && sp.length) {
      let best = null, bd = 64;
      for (let i = 0; i < sp.length; i++) {
        const x = sp[i];
        if (!x || x === a || x === rig || x.char === rig) continue;
        const p = (x.group && x.group.position) || x.pos;
        if (!p) continue;
        let d = (p.x - mx) * (p.x - mx) + (p.z - mz) * (p.z - mz);
        const S = x.char && x.char._say; if (S && S.to && (S.to === a || (rig._facePlayer && S.to === CBZ.player))) d *= 0.2;      // (it is said to him)
        if (d < bd) { bd = d; best = x; }
      }
      if (best && headPoint(best, st.tgt)) return true;
    }
    // somebody knocked about, or off his feet, near him (entities/jostle.js)
    const J = CBZ.jostle && CBZ.jostle.seen;
    if (J && J.who && now - J.at < 1300 + 1700 * J.k && J.who !== rig && J.who !== a && !(rig._facePlayer && J.who === CBZ.player)) {
      const p = J.who === CBZ.player ? CBZ.player.pos : J.who.group.position, r = 5 + 6 * J.k;
      if ((p.x - mx) * (p.x - mx) + (p.z - mz) * (p.z - mz) < r * r && headPoint(J.who, st.tgt)) return true;
    }
    // (he looks at you as you come, and as you pass, and does not look away)
    if (rig.faceRest && rig.faceRest.tic === "stare" && CBZ.player && CBZ.player.pos && !rig._facePlayer) { const X = CBZ.player.pos, q = (X.x - mx) * (X.x - mx) + (X.z - mz) * (X.z - mz); if (q < 196 && q > 0.01 && headPoint(CBZ.player, st.tgt)) return true; }
    // the player, when he is near and in front (or is the one being talked to)
    const P = CBZ.player && CBZ.player.pos;
    if (P && !rig._facePlayer) {
      const dx = P.x - mx, dz = P.z - mz, d2 = dx * dx + dz * dz;
      if (d2 < TRACK_DIST * TRACK_DIST && d2 > 0.01) {
        const e = rig.group.matrixWorld.elements;
        // the body's forward (+z) in world
        const fx = e[8], fz = e[10], fl = Math.sqrt(fx * fx + fz * fz) || 1;
        const dot = (dx * fx + dz * fz) / (fl * Math.sqrt(d2));
        if (dot > 0.1 || isSpeaking(rig, now)) {
          if (headPoint(CBZ.player, st.tgt)) return true;
        }
      }
    }
    return false;
  }

  function updateRig(rig, dt, now) {
    const H = HU();
    const st = stateOf(rig, now);
    const a = rig._faceActor || null;
    let mood = moodOf(rig, a, now);
    if (mood === "n" && rig.gait && rig.gait.reel) mood = "worn";              // (his eyes half shut: entities/gait.js, a drunk)
    const speaking = isSpeaking(rig, now), part = speaking ? saying(rig, now) : null, since = _since;
    if (part && (mood === "n" || mood === "smile" || mood === "hard" || mood === "worn") && SAY_MOOD[part.kind]) mood = SAY_MOOD[part.kind];
    const M = MOODS[mood] || MOODS.n;
    if (mood !== st.lastMood) { st.lastMood = mood; st.nextPick = 0; }
    // the pang: up in a fifth of a second, held, let go; between two of them he breathes through his mouth
    let pang = 0, pant = 0;
    if (mood === "pain") {
      const P = 2100 + 1500 * st.seed, u = ((now + st.seed * 7919) % P) / 1000;
      pang = Math.max(0, Math.min(1, u < 0.2 ? u / 0.2 : 1 - (u - 0.55) / 0.7)) * (0.35 + 0.65 * _pain);
      pant = 0.5 + 0.5 * Math.sin(now * 0.0085 + st.seed * 6.28);
    }
    // the face he died with
    let end = null;
    if (mood === "dead") { end = st.end; if (!end) { const u = Math.random(), v = Math.random(); end = st.end = { closed: u < 0.4 ? 1 : u < 0.75 ? 0.40 + 0.28 * v : 0.06 + 0.16 * v, open: 0.018 + 0.034 * Math.random(), yaw: (Math.random() - 0.5) * 0.4, pitch: (Math.random() - 0.35) * 0.3 }; } }
    else st.end = null;

    // ---- lids: mood + blink ----
    st.lidU = damp(st.lidU, M.lidU + 0.24 * pang, 9, dt);
    st.lidL = damp(st.lidL, M.lidL + 0.16 * pang, 9, dt);
    // dying eyes drift shut; a knockout snaps them; waking opens them slowly
    const shut = end ? end.closed : M.closed + 0.92 * pang;
    st.closed = damp(st.closed, shut, shut > st.closed ? (end ? 2.5 : 9) : 4, dt);
    let blink = 0;
    if (M.blink < 50) {
      if (st.blinkT < 0 && now >= st.nextBlink) { st.blinkT = 0; st.blinkDur = 0.17 + Math.random() * 0.08; }
      if (st.blinkT >= 0) {
        st.blinkT += dt;
        const t = st.blinkT, c = st.blinkDur * 0.38;
        blink = t < c ? t / c : Math.max(0, 1 - (t - c) / (st.blinkDur - c));
        blink = blink * blink * (3 - 2 * blink);
        if (t >= st.blinkDur) {
          st.blinkT = -1;
          const base = (speaking ? 1800 : 2600) * M.blink;
          st.nextBlink = now + base + Math.random() * base * 1.3;
          if (Math.random() < 0.12) st.nextBlink = now + 110 + Math.random() * 90;   // a double blink
        }
      }
    }

    // ---- gaze ----
    const bump = bumpedBy(rig);                             // (he looks right round at him, and goes on looking as he goes)
    const J = CBZ.jostle && CBZ.jostle.seen;                // (a man goes down over there: heads come round, not all at once)
    if (J && J.at !== st.sawAt) { st.sawAt = J.at; if (now - J.at < 600) st.nextPick = Math.min(st.nextPick, now + 110 + Math.random() * 380); }
    if (M.look || bump) {
      if (now >= st.nextPick || bump) {
        const had = st.hasTgt, down = mood === "pain" && !bump && Math.random() < 0.65;      // (his eyes keep going back to what was done to him)
        st.hasTgt = !down && pickTarget(rig, a, st, mood, now);
        st.nextPick = now + (mood === "fear" ? 180 : 300) + Math.random() * 500;
        if (down) { st.idleYaw = (Math.random() - 0.5) * 0.25; st.idlePitch = -0.26 - 0.08 * Math.random(); st.nextPick = now + 600 + Math.random() * 1500; }
        else if (!st.hasTgt && (had || Math.random() < 0.3)) {
          st.idleYaw = (Math.random() - 0.5) * 0.7;
          st.idlePitch = (Math.random() - 0.6) * 0.25;
          st.nextPick = now + 900 + Math.random() * 2400;
        }
      }
    } else st.hasTgt = false;
    if (rig.glance) { st.hasTgt = false; st.idleYaw = rig.glance > 0 ? 0.42 : -0.42; st.idlePitch = 0; st.nextPick = now; }      // (in a fight, his eyes off the man for a second: systems/melee.js lookRound)
    let wantYaw = st.hasTgt ? 0 : (M.look ? st.idleYaw : 0), wantPitch = st.hasTgt ? 0 : (M.look ? st.idlePitch : 0), wantVerge = 0.012;
    const near = rig.faceNodes.near;
    if (st.hasTgt && near.matrixWorld) {
      _m.copy(near.matrixWorld).invert();
      _v.copy(st.tgt).applyMatrix4(_m);
      const R = rig.faceRest;
      const U = R.K.U, dx = _v.x * U[0], dy = (_v.y - R.eyeY) * U[1], dz = (_v.z - R.eyeZ) * U[2];      // (the head is drawn narrower than it is high: true lengths)
      const hz = Math.sqrt(dx * dx + dz * dz) || 1e-4;
      if (dz > 18) {
        wantYaw = Math.atan2(dx, dz);
        wantPitch = Math.atan2(dy, hz);
        wantVerge = Math.min(0.12, Math.atan2(R.K.eye[0] * 0.00108, Math.sqrt(dx * dx + dy * dy + dz * dz)));      // (his eyes are in the head's millimetres)
      } else if (bump) wantYaw = dx > 0 ? 0.5 : -0.5;
      else st.hasTgt = false;                               // it went behind him
    }
    if (end) { wantYaw = end.yaw; wantPitch = end.pitch; st.sYaw = st.sPitch = 0; }
    // micro-saccades: a live stare is never perfectly still
    else if (now >= st.nextSacc) {
      const k = mood === "fear" ? 2.2 : 1;
      st.sYaw = (Math.random() - 0.5) * 0.07 * k; st.sPitch = (Math.random() - 0.5) * 0.045 * k;
      st.nextSacc = now + (mood === "fear" ? 250 : 600) + Math.random() * 1900;
    }
    const ty = wantYaw + st.sYaw, tp = wantPitch + st.sPitch;
    // a big jump of the eyes often carries a blink with it
    if (Math.abs(ty - st.yaw) > 0.3 && st.blinkT < 0 && Math.random() < 0.35 && M.blink < 50) st.nextBlink = now;
    st.yaw = damp(st.yaw, Math.max(-0.5, Math.min(0.5, ty)), 26, dt);
    st.pitch = damp(st.pitch, Math.max(-0.34, Math.min(0.34, tp)), 26, dt);
    st.verge = damp(st.verge, wantVerge, 8, dt);

    // ---- mouth ----
    let open = end ? end.open : M.open, round = 0;
    let shape = M.mouth, brow = M.brow;
    if (mood === "pain") { if (pang > 0.35) { shape = "grimace"; brow = "a"; open = 0.004; } else { shape = _pain > 0.6 ? "fear" : "n"; open = 0.004 + 0.014 * pant * (0.4 + 0.6 * _pain); } }
    if (speaking && mood !== "dead" && mood !== "out" && mood !== "sleep") {
      const so = speechOpen(rig._say, now); round = so > 0 ? _round : 0;
      if (so >= 0) {
        open = so > 0.02 ? Math.max(open * 0.5, 0.003 + so * (rig._say.loud ? 0.036 : 0.027)) : 0;
        if (mood === "angry") shape = so > 0.4 && rig._say.loud ? "snarl" : "n";
        else if (mood === "smile" && so > 0.25) shape = "n";
      }
    } else if (a && (a.aiState === "socialize" || a.state === "chat") && mood === "smile") {
      // a pair talking with no line on screen: murmur in bursts
      if (now >= st.murT) { st.murOn = !st.murOn; st.murT = now + (st.murOn ? 900 + Math.random() * 1800 : 1200 + Math.random() * 2600); }
      if (st.murOn) {
        st.murmur += dt * 11;
        open = 0.003 + 0.016 * Math.max(0, Math.sin(st.murmur) * Math.cos(st.murmur * 0.43 + 1.1));
        shape = "n";
      }
    }
    const tic = rig.faceRest.tic; if (tic && !speaking && (mood === "worn" || mood === "hard")) {
      if (now >= (st.ticT || 0)) { st.ticOn = !st.ticOn; st.ticT = now + (tic === "mutter" ? (st.ticOn ? 2200 + Math.random() * 3800 : 900 + Math.random() * 1800) : st.ticOn ? 260 : 1600 + Math.random() * 4200); st.ticS = Math.random() < 0.5 ? -1 : 1; }
      if (st.ticOn && tic === "mutter") { st.murmur += dt * 13; open = 0.002 + 0.015 * Math.max(0, Math.sin(st.murmur) * Math.cos(st.murmur * 0.37 + 0.6)); shape = "n"; }      // (to nobody)
    }
    if (mood === "angry" && (rig.punchT > 0 || rig.kickT > 0)) { shape = "snarl"; open = Math.max(open, 0.006); }
    if (rig.tauntT > 0 && !speaking) { shape = "snarl"; open = Math.max(open, 0.004 + 0.032 * Math.max(0, Math.sin(now * 0.017 + (rig.phase || 0)) * Math.cos(now * 0.0047))); }      // (what a man shouts with his hands out)
    st.open = damp(st.open, open, speaking ? 45 : 12, dt);
    st.browY = damp(st.browY, (pang > 0.35 ? -0.012 : M.browY) + (speaking ? 0.002 * Math.sin(now * 0.004) + (part && part.kind === "ask" ? 0.008 : 0) : 0), 8, dt);

    const p = st.pose;
    p.blink = Math.max(st.closed, blink);
    p.lidU = st.lidU; p.lidL = st.lidL;
    p.yaw = st.yaw; p.pitch = st.pitch; p.verge = st.verge;
    p.open = st.open < 0.002 ? 0 : st.open;
    p.mouth = shape; p.brow = brow; p.browY = st.browY; p.round = round; p.dt = dt; p.still = M.blink > 50;
    H.facePose(rig, p);

    // ---- the head follows the eyes (additive neck offset, never the player's own) ----
    // ..and he nods to his own words, shakes it to a no, puts it on one side to a question.
    // Your own head turns to whoever talks to you, as long as nothing else wants it.
    const neck = rig.neck, you = !!rig._facePlayer;
    if (neck) {
      neck.rotation.x -= st.addPitch + st.gx;
      neck.rotation.y -= st.addYaw + st.gy;
      neck.rotation.z -= st.gz;
      st.gx = st.gy = st.gz = 0;
      if (you && (rig.aimingPose || rig.carryPose || rig.riding || rig.swimming || rig.skydiving || (rig.fall && rig.fall.on) || !bump && !(CBZ.speech && CBZ.speech.speakers && CBZ.speech.speakers().length))) st.hasTgt = false;
      st.look = damp(st.look, st.hasTgt ? 1 : 0, bump ? 10 : 5, dt);
      let yawOff = 0, pitchOff = 0;
      if (st.look > 0.002 && neck.parent && neck.parent.matrixWorld) {
        _m.copy(neck.parent.matrixWorld).invert();
        _v.copy(st.tgt).applyMatrix4(_m);
        const dx = _v.x - neck.position.x, dz = _v.z - neck.position.z;
        const dy = _v.y - (neck.position.y + (rig.profile ? rig.profile.headSize * 0.55 * (rig.profile.headK || 1) : 0.33));   // the eye line, as the head is drawn
        const hz = Math.sqrt(dx * dx + dz * dz) || 1e-4;
        if (dz > -0.2 || bump) {
          yawOff = (bump ? Math.max(-1.15, Math.min(1.15, Math.atan2(dx, dz))) : Math.max(-0.6, Math.min(0.6, Math.atan2(dx, dz) * 0.7))) * st.look;
          pitchOff = Math.max(-0.24, Math.min(0.24, -Math.atan2(dy, hz) * 0.55)) * st.look;
        }
      }
      st.addYaw = damp(st.addYaw, yawOff, bump ? 11 : 6, dt);
      st.addPitch = damp(st.addPitch, pitchOff, 6, dt);
      if (part && M.look) {
        const u = since, k = part.kind, env = (a0, len) => { const q = (u - a0) / len; return q > 0 && q < 1 ? Math.sin(q * Math.PI) : 0; };
        if (k === "refuse") st.gy = Math.sin(u * 10.5) * 0.17 * env(0, 1.2);
        else if (k === "ask") { st.gz = 0.10 * Math.min(1, u * 3) * ((rig.standSide || 1) < 0 ? -1 : 1); st.gx = -0.05 * Math.min(1, u * 3); }
        else if (k === "grieve") { st.gx = 0.24 * Math.min(1, u * 2); st.gy = Math.sin(u * 2.6) * 0.09; }
        else if (k === "threaten" || k === "stop") st.gx = 0.10 * env(0, 0.4) - 0.05;
        else st.gx = 0.10 * env(0.05, 0.42) + 0.06 * env(1.0, 0.4);
        neck.rotation.x += st.gx; neck.rotation.y += st.gy; neck.rotation.z += st.gz;
      }
      if (tic && st.ticOn && !part && (mood === "worn" || mood === "hard")) {
        if (tic === "twitch") { const q = Math.max(0, Math.min(1, (st.ticT - now) / 260)), e = Math.sin(q * Math.PI); st.gy = st.ticS * 0.20 * e; st.gz = -st.ticS * 0.12 * e; }
        else if (tic === "mutter") { st.gx = 0.10 + 0.045 * Math.sin(st.murmur * 0.31); st.gy = 0.10 * Math.sin(st.murmur * 0.13); }
        neck.rotation.x += st.gx; neck.rotation.y += st.gy; neck.rotation.z += st.gz;
      }
      neck.rotation.x += st.addPitch;
      neck.rotation.y += st.addYaw;
    }
  }

  // leaving the near tier: hand the neck back clean
  function releaseNeck(rig) {
    const st = rig._fa;
    if (!st || !st.v2 || !rig.neck) return;
    rig.neck.rotation.x -= st.addPitch + st.gx; rig.neck.rotation.y -= st.addYaw + st.gy; rig.neck.rotation.z -= st.gz;
    st.addPitch = 0; st.addYaw = 0; st.look = 0; st.gx = st.gy = st.gz = 0;
  }

  /* ---- HOW TALL IS HIS HEAD ON THE SCREEN? --------------------------------
     Asked of the camera that DRAWS, when it draws. This file used to look at
     CBZ.camera once a tick, and so did everything else that decides how much
     of a person to show. A film take moves that camera after the tick, two
     shots of one tick move it twice, a scope or the news desk is another
     camera altogether: each drew faces chosen for somebody else's view, and
     as the view changed hands they flickered. So the scene's own
     before-render hook measures every head for the camera in hand:
       rig._px     the tallest any camera drew it since the last tick
       rigHeadPx   that number (0 = on nobody's screen)
     A head too big for the light skull is swapped right there, before this
     very picture is taken, and the instanced crowd is cut again for the lens
     if it is not the one it was cut for (CBZ.pedInstanceView). Going DOWN a
     tier waits for the tick. Cost: one distance per rig per render. */
  /* THE NEAR HEAD WAITS FOR ITS PROGRAM. It draws itself (its neck bends), with a
     program of its own; put on while that is still with the driver, he was a pair of
     eyes and a mouth in the air until it came. He keeps the middle head till then,
     which is drawn with what all the rest of him is. Once linked, for good. */
  let nearAsk, nearOk = false;
  function nearHeadReady(rig) {
    if (nearOk) return true;
    if (!CBZ.programTicket || !rig.head || !HU().geometry) return true;
    if (nearAsk === undefined) {
      const R = rig.faceRest, o = Object.create(rig.head);
      o.geometry = HU().geometry.head(R.id, null, 0, HU().headShade(R)); o.morphTargetInfluences = undefined; o.updateMorphTargets();
      nearAsk = CBZ.programTicket(o);
    }
    if (!CBZ.programLinked(nearAsk)) return false;
    if (!nearAsk || nearAsk.ok) nearOk = true;
    return true;
  }
  // the lighter head is there (hair and beard are laid for each: character.js faceSoon). Till then he keeps the one he has on
  function can(H, rig, near, mid) { return !H.faceSoon || H.faceSoon(rig, undefined, near, mid); }
  function measure(cam, H, stamp, ahead) {
    const e = cam.matrixWorld.elements, k = HEAD_M * H * 0.5 * Math.abs(cam.projectionMatrix.elements[5]);
    const ortho = !!cam.isOrthographicCamera;
    const cx = e[12], cy = e[13], cz = e[14], fx = -e[8], fy = -e[9], fz = -e[10];
    // the cone of the picture's own corner, padded a body's width
    const ax = 1 / (Math.abs(cam.projectionMatrix.elements[0]) || 1), ay = 1 / (Math.abs(cam.projectionMatrix.elements[5]) || 1);
    const cosEdge = ortho ? -2 : 1 / Math.sqrt(1 + ax * ax + ay * ay);
    let promoted = false;
    for (let i = 0; i < rigs.length; i++) {
      const rig = rigs[i], g = rig.group;
      if (!g || !g.parent || !g.visible) continue;
      // (before the cut his own matrix is a step old: where he stands now, worked out and not written, the cut shifts it itself)
      const m = ahead ? g.parent.matrixWorld.elements : g.matrixWorld.elements, at = g.position;
      const wx = ahead ? m[0] * at.x + m[4] * at.y + m[8] * at.z + m[12] : m[12], wy = ahead ? m[1] * at.x + m[5] * at.y + m[9] * at.z + m[13] : m[13], wz = ahead ? m[2] * at.x + m[6] * at.y + m[10] * at.z + m[14] : m[14];
      const dx = wx - cx, dy = wy + 1.5 - cy, dz = wz - cz, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-3;
      let px = 0;
      if (d < 3 || (dx * fx + dy * fy + dz * fz) / d > cosEdge - 1.6 / d) px = ortho ? k : k / Math.max(0.3, d);
      if (rig._pxAt !== stamp) { rig._pxAt = stamp; rig._px = px; } else if (px > rig._px) rig._px = px;
      const R = rig.faceRest;
      // (his next head was not made yet when the crowd was cut, and came in the pieces since: he puts it on before the next cut)
      if (!ahead && rig._askAt === stamp && px < rig._askPx * 1.2) continue;
      const was = promoted; promoted = false;
      // (somebody coming up from far off: his crowd's head is laid while he is a dozen pixels tall, not in the picture he passes the line in)
      if (px >= NEAR_PX && !R.near && !(px < NEAR_PX * 1.7 && HU().faceSoon && !HU().faceSoon(rig, undefined, true, true))) { if (!R.mid && HU().faceMid && !(nearHeadReady(rig) && HU().faceSoon(rig))) HU().faceMid(rig, true); HU().faceLod(rig, true); promoted = true; }
      if (R.mid && px * eyeK > (rig.inCrowd ? 44 : MID_OFF) && HU().faceMid && nearHeadReady(rig) && HU().faceSoon(rig)) { HU().faceMid(rig, false); promoted = true; }
      if (rig._hairMid && px * eyeK > HAIR_OFF) { HU().hairTier(rig, false); promoted = true; }
      if (ahead && !promoted) { rig._askAt = stamp; rig._askPx = px; }
      promoted = promoted || was;
    }
    return promoted;
  }
  /* ..AND BEFORE THE CROWD IS CUT. A head that grew into the light one's place was found out in the draw, after
     entities/pedinstance.js had cut the crowd, and the whole of it was cut and sent a second time: in every third picture
     of somebody turning round before a rally. The cut asks here first, for the lens it cuts for; the draw still measures,
     and finds nobody left. */
  CBZ.rigHeadsAhead = function (cam) {
    if (hooked && hooked === CBZ.scene && HU() && rigs.length) measure(cam, CBZ.renderer && CBZ.renderer.domElement ? CBZ.renderer.domElement.height : 720, frame, true);
  };
  CBZ.rigHeadPx = function (rig) { return rig && rig._pxAt != null ? rig._px : 99; };   // never measured: assume he is seen
  /* ..AND HOW BIG THAT IS TO THE EYE. A phone packs two or three pixels into a
     point, and a point there is about 1.2 desktop pixels to look at (a sixth of
     a millimetre from a foot away, against a quarter from two). So a phone on
     its side shows a man at half the size a desk does, and one held upright at
     nearly the same. What decides whether a HEAD may be the light one is pixels,
     on any screen; what decides how much WORK a body is worth (how often it is
     posed, whether its fingers are separate, whether the solver throws it) is
     this. The unit is a pixel of a 1080-line desktop picture. */
  let eyeK = 1;
  const POINT = 1.2;
  function eyeOf(H, dom) {
    if (CBZ.deviceClass !== "phone") return 1;
    const css = (dom && dom.clientHeight) || (typeof window !== "undefined" && window.innerHeight) || H / 2;
    return POINT * css / Math.max(1, H);
  }
  CBZ.rigEyePx = function (rig) { return rig && rig._pxAt != null ? rig._px * eyeK : 99; };
  let hooked = null;
  function hook() {
    const S = CBZ.scene;
    if (!S || hooked === S) return;
    hooked = S;
    const was = S.onBeforeRender;
    S.onBeforeRender = function (renderer, scene, camera, target) {
      if (was) was.apply(this, arguments);
      if (!camera || !HU() || !rigs.length) return;
      const H = target ? target.height : (renderer.domElement ? renderer.domElement.height : 720);
      const up = measure(camera, H, frame);
      if (!target) eyeK = eyeOf(H, renderer.domElement);
      if ((!target || target.filmsPeople) && CBZ.pedInstanceView) CBZ.pedInstanceView(camera, up);
    };
  }

  CBZ.rigTiers = true;                                      // who is worth his full body is asked here (character.js _autoLod)
  function tick(dt) {
    const H = HU();
    if (!H || !H.facePose) return;
    const _P = CBZ.player;
    frame++;
    if (_P && _P._aircraft && _P.pos && _P.pos.y > 110 && (frame & 3) !== 0) return;
    hook();
    if (frame % 30 === 1) { sweepActors(); if (away.length) comeBack(); }
    const now = CBZ.now || 0;
    const prune = frame % (WEAK ? 30 : 240) === 0;
    for (let i = rigs.length - 1; i >= 0; i--) {
      const rig = rigs[i], g = rig.group, R = rig.faceRest;
      if (!g || !g.parent) {
        // off the scene: forget it after a while, and leave it whole (near,
        // at rest) in case it comes back unregistered
        if (prune && ++rig._faceOrphan >= 2) {
          releaseNeck(rig); H.faceLod(rig, true); H.facePose(rig, H.faceRestPose);
          rig._faceReg = false; rig._fa = null;
          rigs[i] = rigs[rigs.length - 1]; rigs.pop();
          if (WEAK) away.push(new WeakRef(rig));
        }
        continue;
      }
      rig._faceOrphan = 0;
      rig._faceIx = i;
      /* HIS OWN HEAD IS A MEGABYTE (every thing it does is laid out whole), and a town is made of people nobody looks at: a hundred
         and forty of them kept theirs for good. Who has not been in a picture for a few seconds wears the crowd's; his own is asked
         for again as he comes into one (measure), and is mostly still there (character.js NEAR_KEEP). */
      if (R.near && !R.mid && !rig.faceCamera && H.faceMid) {
        if (g.visible && rig._pxAt != null && rig._px > 0) rig._outAt = 0;
        else if (!rig._outAt) rig._outAt = frame;
        else if (frame - rig._outAt > 150 && can(H, rig, true, true)) { rig._outAt = 0; H.faceMid(rig, true); }
      }
      if (!g.visible) continue;
      // (what the last picture made of him; an unmeasured face waits for its first measure rather than running full-rate at px=99)
      const px = rig._pxAt != null ? rig._px : (rig.faceCamera ? 99 : 0);
      if ((rig._tierAt == null || ((i + frame) & 7) === 0) && rig._autoLod && !rig._lodExt && rig._pxAt != null) rig._autoLod(true);
      if (!rig._hairMid && px > 0 && px * eyeK < HAIR_ON && H.hairTier && !rig.faceCamera) H.hairTier(rig, true);
      if (R.near) {
        if (px > 0 && px < FAR_PX) { if (can(H, rig, false, R.mid)) { releaseNeck(rig); H.faceLod(rig, false); } continue; }
        // (one of a crowd packed round you: the middle head from seven metres, city/mob.js)
        if (!R.mid && px > 0 && px * eyeK < (rig.inCrowd ? 38 : MID_ON) && H.faceMid && !rig.faceCamera && can(H, rig, true, true)) H.faceMid(rig, true);
      } else continue;                                      // a light head is promoted by the camera that sees it (measure)
      if (px <= 0 && !rig.faceCamera) continue;             // on nobody's screen: he keeps the face he had
      // (a blink is a tenth of a second and a few pixels: how often a face is worked out goes by its size too)
      const busy = !rig.faceCamera && ((CBZ.stepLoad && CBZ.stepLoad() >= 2) || CBZ.frameWorkMs > 24);
      const ey = rig.faceCamera ? 99 : px * eyeK, ev = (ey < 10 ? 16 : ey < LIVE_PX ? 8 : ey < 26 ? 2 : 1) * (busy ? 2 : 1);
      if (ev > 1 && (i + frame) % ev) continue;
      updateRig(rig, Math.min(dt * ev, 0.1), now);
    }
  }

  CBZ.faceAudit = function () {
    let near = 0, far = 0;
    for (let i = 0; i < rigs.length; i++) (rigs[i].faceRest.near ? near++ : far++);
    return { rigs: rigs.length, near: near, far: far };
  };

  // every frame (faces live on menus too), LATE (88): after animChar posed the neck
  if (typeof CBZ.onAlways === "function") CBZ.onAlways(88, tick);
})();
