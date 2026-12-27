/* ============================================================
   entities/survivorlife.js: THE OTHER NINETY-NINE ARE PEOPLE.

   entities/survivorbot.js decides where a survivor goes (the right kind of
   place, a wrong one, or after somebody who seems to know). This file is what
   makes him somebody on the way there. It only runs in the disaster game.

   WHO THEY ARE WITH. About half of the island came with somebody: couples,
   friends, grown families. They are dropped side by side, walk hand in hand,
   and share one plan: the cooler head leads. The one in front slows, looks
   back, stops and calls the name. When one is hurt the other goes back. When
   the thing has passed whoever was torn apart goes looking, and they hold on
   to each other; or one kneels by the other and covers him.

   THE FIRST SECONDS. Nobody runs at once. Some stop and point, some put a
   phone up and go on filming long after they should have gone, some carry on
   with what they were doing.

   WHAT THE BODY DOES. The ground shakes: down on the knees, hands over the
   neck. Things fall: bent, forearms over the skull. Wind: leaned into it, an
   arm over the eyes, down on the haunches or both arms round a tree in the
   gusts. Smoke: a sleeve over the mouth, then hands and knees under it. Cold:
   the arms wrapped round him, shivering; indoors sat against each other. The
   flood: a tree or a pole on the way past, held until the arms give out; and
   somebody on the edge who reaches down.

   WHAT IT TAKES. Everybody has his own wind: a pensioner is blown after a
   short run and stops with his hands on his knees, a fit man is not. A runner
   on his last breath, on shaking ground, or on bad luck catches his foot.

   WHO KNOWS. The ones who know what to do say it: stop, point, call it out.
   Whoever is still stood there staring hears them, and half of them follow.

   THE HURT. A bad knock leaves a limp. Worse, and he sits down where he is and
   holds it. What is wrong with him is a wound (b._inj: modes/surv_aid.js, one
   list for everybody), and whoever belongs to him, or has the nerve, kneels and
   sees to it with the same hands you and the ambulance crew have (treat), then
   walks him to the camp with an arm over the shoulder; where it is too bad to
   stop he takes him by the wrists and drags him clear first. With a broken leg
   and nobody there he crawls. Who was under a building when it came down can be
   caught by the legs at the edge of it, or by a boulder, or under what slid off
   a roof, and is dug out by whoever hears, and by the engine's crew.

   A DOOR LETS TWO THROUGH AT A TIME. Six and more at one are a press: slow,
   forearms up, and sometimes somebody goes down in it.

   AFTERWARDS people sit down, hold their heads, call names, ring home, and lay
   something over the dead. Somebody sits down by whoever is crying.

   AND YOU CAN. The same things with your hands (mine(), below): get him up and
   walk him out on your shoulder, lift the slab, pull him out of the water,
   cover him. systems/survival_interact.js puts them on the card.

   EVERY NUMBER HERE IS THE MATCH'S. Which client you are on may not change who
   lives, so everything that decides anything reads the sim clock and hashes
   (CBZ.survBrain.hmix); only what is seen or heard asks the camera.
   COST: the thinking is on the crowd's own stagger (every 3rd or 7th frame);
   the lists of who needs whom are rebuilt four times a second.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.survBrain || !CBZ.bodyPose) return;
  const S = CBZ.survBrain, BP = CBZ.bodyPose, hmix = S.hmix, damp = CBZ.damp;
  const on = () => CBZ.game.mode === "survival";
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const first = (b) => String(b.name || "").split(" ")[0];
  const vec = () => new THREE.Vector3();

  // ---- what is going on, read once a frame for everybody -------------------
  const C = { shake: 0, T: 0, adv: null, id: null, phase: null, live: false, ep: 0, endT: -99, calm: false, wind: false, smoke: false, scanT: 0, seq: 0 };
  const CALM = 40;                                        // s after a disaster that people are still in it
  const needs = [], sads = [], bonds = [], traps = [], sheets = [], sinking = [];
  let doors = null;                                       // people at each door right now
  const N = { bonds: 0, filmed: 0, pointed: 0, ignored: 0, covered: 0, clung: 0, crawled: 0, gave: 0, hauled: 0, tended: 0, walked: 0, trapped: 0, freed: 0, crawledOff: 0, trampled: 0, hugs: 0, sat: 0, sheets: 0, wentBack: 0, called: 0, grieved: 0, blown: 0, stumbled: 0, fell: 0, led: 0, heeded: 0, shielded: 0, dragged: 0, comforted: 0, rang: 0, gawked: 0, yours: 0 };

  function threat(b) { return C.live && CBZ.disasters.threatAt ? CBZ.disasters.threatAt(b.pos.x, b.pos.z) : 0; }
  const busy = (b) => !!(CBZ.body && CBZ.body.busy(b));
  const up = (b) => !!b && !b.dead && (b.isMe || !busy(b));
  const AID = () => CBZ.survAid || null;
  const hurtA = (a) => !!a && a.k === "sit" && !!a.hurt;                   // sat holding a wound
  // is this one really on his way to somebody, or on his knees by him (surv_aid.js treat has him then)
  const coming = (h) => up(h) && (h.isMe || h._svc === "aid" || !!h.life && !!(h.life.go || h.life.then || h.life.act && h.life.act.k === "drag"));

  // ---- what they say: a few words, near you, never two at once --------------
  let saidAt = -9;
  function say(b, line, soon) {
    const p = CBZ.player && CBZ.player.pos, V = CBZ.speech;
    if (!p || !V || !line) return;
    const dx = b.pos.x - p.x, dz = b.pos.z - p.z;
    if (dx * dx + dz * dz > 26 * 26 || C.T - saidAt < (soon ? 0.7 : 1.8)) return;
    if (V.say(b, line, { secs: 1.7 })) saidAt = C.T;
  }
  const of = (list, h) => list[Math.floor(h * list.length) % list.length];
  const SAY = {
    look: ["Look!", "Look at that!", "What is that?", "Over there!"],
    film: ["Are you seeing this?", "Oh my God, look.", "I'm getting this."],
    ignore: ["It'll blow over.", "It's nothing.", "They always say that."],
    turn: ["What was that?", "We need to go.", "Did you hear that?"],
    pull: ["Come on!", "Keep hold of me!", "Don't let go!", "Stay with me!"],
    hurt: ["My leg.", "I can't walk.", "Help me!"],
    tend: ["I've got you.", "Let me see it.", "Can you stand?"],
    lift: ["Up you get.", "Lean on me.", "Put your arm round me."],
    pinned: ["I'm under here!", "I can't move!", "Get it off me!"],
    dig: ["Help me lift this!", "Somebody's under here!", "Hold on, we've got you."],
    water: ["Hold on!", "I can't hold it!", "Help!"],
    haul: ["Give me your hand!", "Grab my hand!"],
    found: ["You're alright.", "I thought I'd lost you.", "I've got you."],
    dead: ["No. No.", "Wake up.", "Please."],
    after: ["Is everybody alright?", "Is anyone hurt?", "Is it over?"],
    press: ["Stop pushing!", "Let me in!", "Move!"],
    drag: ["I've got you. Come on.", "Stay with me.", "Nearly there."],
    home: ["I'm alright. I'm alright.", "I'm okay. Are you okay?", "It's me. I'm fine."],
    comfort: ["It's alright.", "I'm here.", "It's over now."],
    lost: ["Has anybody seen her?", "Has anybody seen him?"],
    thanks: ["Thank you.", "Thank God you came.", "I thought nobody was coming."],
  };
  // what somebody who knows calls out, by the kind of place that is the answer
  const LEAD = {
    indoors: ["Get inside!", "Everybody inside!", "Get under a roof!"], indoors_far: ["Get inside, away from it!", "Not here! Further!"],
    high: ["Get up high!", "Up the hill!", "Get off the beach!"], open: ["Outside! Get out in the open!", "Get away from the walls!"],
    clear: ["This way! It's clear!", "Get to the road!"], away: ["Move! This way!", "Go! Go!"],
  };

  // ============================================================
  //  THE ACTS: everything that is not walking. While one is on, the mover
  //  stands down (own) and the body is this file's.
  // ============================================================
  const O = { speed: 0, rate: 0, seed: 0, t: 0, k: 0, side: 1, look: 0, phase: 0, lift: 0, lh: null, rh: null };
  function put(b, x, z, dt, rate) {
    b.pos.x = damp(b.pos.x, x, rate, dt); b.pos.z = damp(b.pos.z, z, rate, dt);
    if (CBZ.collide) CBZ.collide(b.pos, 0.3, b.pos.y + 0.42, b.pos.y + 1.7);
  }
  function faceTo(b, x, z, dt, rate) {
    const want = Math.atan2(x - b.pos.x, z - b.pos.z), g = b.group;
    let d = want - g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
    g.rotation.y += clamp(d, -(rate || 5) * dt, (rate || 5) * dt);
  }
  function start(b, k, o) {
    const L = b.life;
    if (L.act) stop(b, true);
    const a = o || {};
    a.k = k; a.t = 0; a.pose = a.pose || ACT[k].pose; a.kk = a.kk || 0;
    if (L.go) dropGo(L);
    L.act = a; L.pose = null;
    // (out of the crowd's elbow-room pass: whoever came to help him pushed him along in front of himself for ever)
    b._held = !!ACT[k].held || k === "sit" && !a.hide;
    b.target.set(b.pos.x, 0, b.pos.z);
    return a;
  }
  // the end of an act: up off the floor like a person, or at once
  function stop(b, now) {
    const L = b.life, a = L && L.act;
    if (!a) return;
    const D = ACT[a.k];
    L.act = null; b._held = false;
    if (D.end) D.end(b, L, a);
    if (b.isMe) return;                                    // (you get up by yourself)
    if (L.phone) phoneAway(b);
    if (!now && !D.stands && a.k !== "rise") { L.act = { k: "rise", t: 0, pose: "rise", kk: 0, dur: 0.55 + 0.5 * L.seed + (L.limp > 0.2 ? 0.5 : 0) }; b.target.set(b.pos.x, 0, b.pos.z); }
    else { BP.release(b.char); if (b.char && D.stands) b.char.pose = null; L.offT = C.T; }
  }

  const ACT = {
    rise: { pose: "rise", step(b, L, a) { a.kk = Math.min(1, a.t / a.dur); if (a.t >= a.dur) stop(b, true); } },

    // drop, cover, hold on: as long as the ground says, and a breath longer
    cover: {
      pose: "cover",
      step(b, L, a, dt) {
        const q = CBZ.quake && CBZ.quake.motionState ? CBZ.quake.motionState() : null;
        a.kk = q && q.on ? clamp(q.pga01 * 1.6, 0.15, 1.3) : 0.1;
        /* under a table he has it by the leg, or it walks off without him; beside
           somebody of his the near arm goes over them */
        const y = b.group.rotation.y, T = b._quakeDuck, m = a.mate;
        a.lh = a.rh = null; a.pose = "cover";
        if (T && T.x != null) { a.pose = "coverHold"; a.lh = (a.v || (a.v = vec())).set(T.x + Math.cos(y) * 0.40 + Math.sin(y) * 0.28, b.pos.y + 0.46, T.z - Math.sin(y) * 0.40 + Math.cos(y) * 0.28); }
        else if (m && up(m) && dist(m.pos, b.pos) < 1.25) {
          const dx = m.pos.x - b.pos.x, dz = m.pos.z - b.pos.z, d = Math.hypot(dx, dz) || 1, s = dx * Math.cos(y) - dz * Math.sin(y) > 0;
          if (d > 0.62) put(b, b.pos.x + dx / d * 0.3, b.pos.z + dz / d * 0.3, dt, 2);
          a[s ? "lh" : "rh"] = (a.v || (a.v = vec())).set(m.pos.x + dx / d * 0.06 + Math.sin(m.group.rotation.y) * 0.24, m.pos.y + 0.50, m.pos.z + dz / d * 0.06 + Math.cos(m.group.rotation.y) * 0.24);
        }
        if (b._quakeDuck || b._qkBrace) a.till = C.T + 0.8 + 2.4 * L.seed;
        else if (C.T > a.till) stop(b);
      },
    },

    /* SAT DOWN. kind: "knees" (in a shelter, against the cold), "head" (the
       head in the hands), "hurt" (holding a leg), "spent". */
    sit: {
      pose: "knees",
      think(b, L, a) {
        if (a.hide) return false;                          // the brain goes on asking whether this shelter will do
        if (a.hurt) {
          const I = b._inj;
          if (a.by && !coming(a.by)) a.by = null;
          if (a.till > 1e8 && !I) a.till = C.T + 1;                              // (seen to, and nobody is taking him anywhere)
          if (C.T > a.sayT && !(I && I.job)) { a.sayT = C.T + 5 + 4 * L.seed; const l = I && AID().line(I); say(b, l || of(SAY.hurt, hmix(L.hid, C.seq))); }
          if (!a.by && !(I && I.job) && threat(b) > 0.5 && a.t > 1.5) {
            // it has come for him. On one leg that means on his elbows; anybody else gets up and goes
            if (I && I.kind === "leg" && !I.light && I.state === "down") { N.crawledOff++; start(b, "crawl", { lame: true, lookT: C.T + 0.5, thick: 0 }); return false; }
            if (I && I.light) AID().close(I);
            stop(b);
            return true;
          }
        } else if (C.adv && a.t > 0.8 + 3 * L.seed && (C.phase !== "brief" || a.t > 4)) { stop(b); return true; }
        if (C.T > a.till && !a.by) stop(b);
        return true;
      },
      step(b, L, a, dt) {
        if (a.hide && (b.state !== "hide" || !C.adv)) { stop(b); return; }
        a.kk = damp(a.kk, a.pose === "knees" ? a.hurt ? 1 : clamp((b._blzCold || 0) * 1.4, 0, 1) : a.sob ? (a.arm && up(a.arm) ? 0.35 : 1) : 0, 2, dt);
        if (a.near && up(a.near)) faceTo(b, a.near.pos.x * 0.35 + b.pos.x * 0.65 + Math.sin(a.yaw) * 2, a.near.pos.z * 0.35 + b.pos.z * 0.65 + Math.cos(a.yaw) * 2, dt, 1.2);
      },
    },

    /* UNDER THE SMOKE: the brain still says where; on hands and knees is how.
       (lame: the leg will not take him, and what is coming will not wait) */
    crawl: {
      pose: "crawl",
      think(b, L, a) {
        if (C.T >= a.lookT) { a.lookT = C.T + 0.5; a.thick = smokeAt(b, 1.35); }
        hack(b, L, C.T, a.thick);
        if (a.lame && a.t > 2.5 && threat(b) < 0.28 && a.thick < 0.16) { hurtSit(b, { again: true }); return true; }
        return false;
      },
      step(b, L, a, dt) {
        if (!a.lame && a.t > 1.6 && a.thick < 0.16) { stop(b); return; }
        const dx = b.target.x - b.pos.x, dz = b.target.z - b.pos.z, d = Math.hypot(dx, dz), want = d > 0.7 ? 0.95 - 0.35 * L.limp : 0;
        a.speed = damp(a.speed || 0, want, 4, dt);
        if (d > 0.5) { faceTo(b, b.target.x, b.target.z, dt, 2.4); const y = b.group.rotation.y, s = a.speed * dt; b.pos.x += Math.sin(y) * s; b.pos.z += Math.cos(y) * s; if (CBZ.bodyNet) CBZ.bodyNet.settle(b); if (CBZ.collide) CBZ.collide(b.pos, 0.4, b.pos.y + 0.42, b.pos.y + 1.2); }
        a.phase = (a.phase || L.seed * 6) + a.speed * dt / 0.66 * Math.PI * 2;
        a.kk = clamp(a.thick * 1.2, 0, 1);
      },
    },

    /* DOWN OUT OF THE WIND, on the haunches */
    low: { pose: "low", think(b, L, a) { if (C.T > a.till || !C.live) stop(b); return true; }, step(b, L, a, dt) { const w = windAt(b); a.kk = clamp((w.speed - 14) / 24, 0, 1); faceTo(b, b.pos.x - w.x * 3, b.pos.z - w.z * 3, dt, 3); } },

    /* BOTH ARMS ROUND A TREE OR A POLE. In the wind until it lets up; in the
       flood until the arms give out (a.grip, seconds of it, spent faster the
       harder the water pulls). */
    cling: {
      pose: "cling", held: true, wet: true,
      think(b, L, a) {
        if (a.water) return true;
        if (C.T > a.till || !C.live || windAt(b).speed < 13) { L.clingT = C.T + 7; stop(b, true); }
        return true;
      },
      step(b, L, a, dt) {
        const deep = depthAt(b);
        let fx, fz, pull;
        if (!a.water && deep > 0.95) { a.water = true; a.flow = 0.7; const w = windAt(b); a.fx = w.x; a.fz = w.z; a.sayT = C.T + 1; }      // (the sea has come up round the tree)
        if (a.water) {
          fx = a.fx || 0; fz = a.fz || 1; pull = clamp((a.flow || 0) / 3.2, 0, 1);
          a.grip -= dt * (0.55 + pull * 0.9);
          if (C.T > a.sayT) { a.sayT = C.T + 5; say(b, a.grip < 9 ? "I can't hold it!" : of(SAY.water, hmix(L.hid, C.seq))); }
          if (a.grip <= 0) { N.gave++; L.clingT = C.T + 12; stop(b, true); b.swim = true; b._floatY = b.pos.y; return; }
          if (a.t > 1 && deep < 0.75) { L.clingT = C.T + 5; stop(b, true); b.swim = false; return; }
        } else { const w = windAt(b); fx = w.x; fz = w.z; pull = clamp((w.speed - 15) / 22, 0, 1); }
        // it drags him round to the far side of it, his arms round the trunk at their length
        const r = a.r + 0.30 + 0.10 * pull;
        put(b, a.x + fx * r, a.z + fz * r, dt, 7); faceTo(b, a.x, a.z, dt, 7);
        a.kk = pull; a.pose = a.water && deep > 0.95 ? "clingWater" : "cling";
        if (a.water) {
          const sea = S.seaAt(b.pos.x, b.pos.z), bed = S.standY(b), y = deep > 0.95 ? Math.max(bed, sea - 1.18 + Math.sin(C.T * 1.9 + L.seed * 6) * 0.05) : bed;
          b.pos.y = damp(b.pos.y, y, 6, dt); b.swim = deep > 0.95; b.wet = true;
        } else b.pos.y = S.easeFeet(b.pos.y, S.standY(b), dt);
        // the hands meet on the far side of it
        const yaw = b.group.rotation.y, lx = Math.cos(yaw), lz = -Math.sin(yaw), h = b.pos.y + (a.pose === "cling" ? 1.18 : 1.30), n = a.r * 0.75, m = a.r * 0.8 + 0.03;
        a.lh.set(a.x - fx * n + lx * m * 0.35, h + 0.10, a.z - fz * n + lz * m * 0.35);
        a.rh.set(a.x - fx * n - lx * m * 0.35, h - 0.10, a.z - fz * n - lz * m * 0.35);
      },
    },

    // on the edge, one knee down, an arm out to him, and pulls
    haul: {
      pose: "reach",
      think(b, L, a) { if (!a.who || a.who.dead || !a.who.life.act || a.who.life.act.by !== b) stop(b); return true; },
      step(b, L, a, dt) { const h = a.who.life.act; faceTo(b, a.who.pos.x, a.who.pos.z, dt, 5); a.kk = h && h.k === "hauled" ? h.u : 0; a.rh = h && h.k === "hauled" ? h.hand : null; },
    },
    hauled: {
      pose: "crawl", held: true, wet: true,
      think(b, L, a) { return true; },
      step(b, L, a, dt) {
        if (!up(a.by) || !a.by.life.act || a.by.life.act.who !== b) { if (a.u < 1) { stop(b, true); return; } }
        const T0 = 0.9, T1 = 1.7;                          // s to take the hand, s to come up
        a.u = clamp((a.t - T0) / T1, 0, 1);
        const e = a.u * a.u * (3 - 2 * a.u), h = a.by.pos, dx = b.pos.x - h.x, dz = b.pos.z - h.z, d = Math.hypot(dx, dz) || 1;
        if (a.u < 1) {
          // in over the edge to the ground beside whoever has him, not the last of the water in front
          if (a.sd == null) { a.nx = dx / d; a.nz = dz / d; a.sd = L.seed < 0.5 ? 1 : -1; }
          const to = 1.35 * (1 - e) - 0.12 * e, by = 0.58 * e * a.sd;
          put(b, h.x + a.nx * to + a.nz * by, h.z + a.nz * to - a.nx * by, dt, 5 + 5 * e);
          const sea = S.seaAt(b.pos.x, b.pos.z), y0 = sea - 1.25, y1 = Math.max(S.bedAt(b.pos.x, b.pos.z), h.y - 0.05);
          b.pos.y = damp(b.pos.y, y0 + (y1 - y0) * e, 8, dt); b.swim = e < 0.7;
          a.pose = e < 0.55 ? "clingWater" : "crawl"; a.kk = 0.6; a.speed = 0;
          a.hand.set(b.pos.x + (h.x - b.pos.x) * 0.45, Math.max(sea + 0.25, b.pos.y + 1.05), b.pos.z + (h.z - b.pos.z) * 0.45);
          a.rh = e < 0.55 ? a.hand : null;
        } else {
          if (!a.out) { a.out = a.t; a.rh = null; if (a.by.isMe && AID()) AID().credit(b, CBZ.player); b.swim = false; b._survSwim = 0; N.hauled++; b.char.swimming = false; stop(a.by); }
          b.pos.y = S.easeFeet(b.pos.y, S.standY(b), dt); a.pose = "crawl"; a.kk = 1; a.speed = 0;                  // on his hands and knees, bringing it up
          if (a.t - a.out > 0.4 && C.T > (a.cT || 0)) { a.cT = C.T + 1.1 + L.seed; if (heard(b, 24) && CBZ.cough) CBZ.cough(0.8, b._spec && b._spec.build === "f", 0); }
          if (a.t - a.out > 3.6 + 2 * L.seed) { a.held = false; b._held = false; stop(b); }
          return;
        }
        faceTo(b, h.x, h.z, dt, 6);
      },
    },

    // kneeling by the dead
    beside: {
      pose: "beside",
      think(b, L, a) {
        if (threat(b) > 0.5 && a.t > 1 || C.adv && a.t > 6 + 8 * L.seed || C.T > a.till) stop(b);
        else if (!a.said || C.T > a.said) { a.said = C.T + 6; say(b, of(SAY.dead, hmix(L.hid, C.seq))); }
        return true;
      },
      step(b, L, a, dt) { faceTo(b, a.ax, a.az, dt, 4); a.kk = damp(a.kk, 1, 2.5, dt); },
    },

    // something laid over him, from the knees
    drape: {
      pose: "drape",
      think(b, L, a) { if (threat(b) > 0.5) stop(b); return true; },
      step(b, L, a, dt) {
        faceTo(b, a.ax, a.az, dt, 4);
        a.kk = clamp((a.t - 0.7) / 1.5, 0, 1);
        if (a.t > 0.7 && !a.sheet) a.sheet = lay(a.who, L.seed);
        if (a.sheet) unroll(a.sheet, a.kk);
        if (a.t > 2.9) { const w = a.who, ax = a.ax, az = a.az, kin = L.bond && L.bond.m.indexOf(w) >= 0; if (kin) start(b, "beside", { who: w, ax: ax, az: az, till: C.T + 9 + 6 * L.seed }); else stop(b); }
      },
    },

    /* CAUGHT: by the legs, at the edge of what came down (traps, below) */
    pinned: { pose: "pinned", held: true, wet: true, think() { return true; }, step(b, L, a, dt) { const t = a.trap; b.pos.x = t.x; b.pos.z = t.z; b.pos.y = S.bedAt(t.x, t.z) + 0.02; b.group.rotation.y = t.yaw; a.kk = clamp(1 - a.t / 70, 0.35, 1); a.speed = 0; } },
    dig: {
      pose: "dig",
      think(b, L, a) { if (a.trap.done || threat(b) > 0.62) stop(b); return true; },
      step(b, L, a, dt) { const t = a.trap; faceTo(b, t.sx, t.sz, dt, 5); if (a.t > 0.6) t.work += dt * (0.8 + 0.4 * L.seed) * (b._crew === "fire" ? 1.7 : 1); },
      end(b, L, a) { const i = a.trap.men.indexOf(b); if (i >= 0) a.trap.men.splice(i, 1); },
    },

    // his arm is over somebody's shoulder and he is walked out
    carried: {
      pose: null, held: true, stands: true,
      think() { return true; },
      step(b, L, a, dt) {
        const h = a.by, H = h && h.life;
        if (!up(h) || !H || H.sup !== b) { hurtSit(b, { again: true }); return; }
        const y = h.group.rotation.y, s = a.side, lx = Math.cos(y) * s, lz = -Math.sin(y) * s;
        const x0 = b.pos.x, z0 = b.pos.z;
        put(b, h.pos.x + lx * 0.40 - Math.sin(y) * 0.05, h.pos.z + lz * 0.40 - Math.cos(y) * 0.05, dt, Math.min(11, 2.5 + a.t * 9));
        // as fast as somebody goes on one leg and no faster: run, and you have left him
        const mx = b.pos.x - x0, mz = b.pos.z - z0, m = Math.hypot(mx, mz), most = 3.0 * dt;
        if (m > most) { b.pos.x = x0 + mx / m * most; b.pos.z = z0 + mz / m * most; }
        if (!h.isMe && a.t > 1.5 && dist(b.pos, h.pos) > 1.5) { hurtSit(b, { again: true }); return; }
        b.group.rotation.y = CBZ.lerpAngle ? CBZ.lerpAngle(b.group.rotation.y, y, 1 - Math.exp(-7 * dt)) : y;
        a.speed = h.speed || 0; a.row = s > 0 ? "svLeanR" : "svLeanL";
        const p = s > 0 ? "_svR" : "_svL", ch = b.char;
        if (ch) (ch[p] || (ch[p] = vec())).set(h.pos.x - lx * 0.17 + Math.sin(y) * 0.10, h.pos.y + 1.34, h.pos.z - lz * 0.17 + Math.cos(y) * 0.10);
      },
      end(b, L, a) { if (a.by && a.by.life && a.by.life.sup === b) a.by.life.sup = null; clearHands(b.char); },
    },

    /* TOO BAD TO STOP HERE: he has him by the wrists and goes backwards with
       him, out from under it, a haul and a breath, a haul and a breath. */
    drag: {
      pose: null, stands: true,
      think(b, L, a) {
        const o = a.who, v = o && o.life && o.life.act;
        if (!up(o) || !v || v.k !== "dragged" || v.by !== b) { stop(b, true); return true; }
        const th = threat(b);
        if (C.T > a.dirT) { a.dirT = C.T + 0.8; heading(b, a); }
        if (th > 0.92 && !L.bond && a.t > 1.5) { stop(b, true); return true; }          // (he lets go of him and runs)
        if (a.t > 1.2 && (th < 0.26 || a.gone > 8.5 || a.stuck > 1)) {
          hurtSit(o, { again: true, by: b, wait: 4 }); stop(b, true); tendHim(b, o);
        }
        return true;
      },
      step(b, L, a, dt) {
        const haul = 0.35 + 0.65 * Math.max(0, Math.sin(a.t * 4.6)), want = (0.75 + 0.75 * L.fit) * haul * (a.t < 0.7 ? 0 : 1);
        a.speed = damp(a.speed || 0, want, 7, dt);
        const x0 = b.pos.x, z0 = b.pos.z;
        b.pos.x += a.dx * a.speed * dt; b.pos.z += a.dz * a.speed * dt;
        if (CBZ.bodyNet) CBZ.bodyNet.settle(b);
        if (CBZ.collide) CBZ.collide(b.pos, 0.32, b.pos.y + 0.42, b.pos.y + 1.7);
        const got = Math.hypot(b.pos.x - x0, b.pos.z - z0); a.gone += got;
        a.stuck = a.t > 0.8 && want > 0.4 && got < want * dt * 0.25 ? a.stuck + dt : Math.max(0, a.stuck - dt);
        const o = a.who; if (o) faceTo(b, o.pos.x, o.pos.z, dt, 4);
        a.row = "svDrag"; grip(b, o, b.char, "_svL", "_svR");
      },
      end(b, L, a) { clearHands(b.char); },
    },
    dragged: {
      pose: "dragged", held: true,
      think() { return true; },
      step(b, L, a, dt) {
        const h = a.by, H = h && h.life && h.life.act;
        if (!up(h) || !H || H.k !== "drag" || H.who !== b) { hurtSit(b, { again: true, wait: 0.5 }); return; }
        const dx = b.pos.x - h.pos.x, dz = b.pos.z - h.pos.z, d = Math.hypot(dx, dz) || 1;
        put(b, h.pos.x + dx / d * 1.36, h.pos.z + dz / d * 1.36, dt, 9);
        faceTo(b, b.pos.x + dx, b.pos.z + dz, dt, 5);                                   // the heels are what trails
        a.speed = H.speed || 0; a.kk = 0.5;
        a.lh = a.lh || vec(); a.rh = a.rh || vec(); grip(h, b, a, "lh", "rh");
      },
    },

    /* SAT DOWN BY SOMEBODY who is crying, an arm round them. a.side: which side
       of him they are on. */
    comfort: {
      pose: "comfort", held: true,
      think(b, L, a) {
        const v = a.who && a.who.life && a.who.life.act;
        if (!up(a.who) || !v || v.k !== "sit" || threat(b) > 0.4 || C.T > a.till) { stop(b); return true; }
        if (!a.said && a.t > 1.4) { a.said = true; say(b, of(SAY.comfort, L.seed)); }
        return true;
      },
      step(b, L, a, dt) {
        const o = a.who, y = o.group.rotation.y, lx = Math.cos(y), lz = -Math.sin(y), s = a.side;       // (o is at b's own s side: b sits at -s of him)
        put(b, o.pos.x - lx * s * 0.46, o.pos.z - lz * s * 0.46, dt, 4);
        b.group.rotation.y = CBZ.lerpAngle ? CBZ.lerpAngle(b.group.rotation.y, y, 1 - Math.exp(-5 * dt)) : y;
        const h = a.v || (a.v = vec()); h.set(o.pos.x + lx * s * 0.16 + Math.sin(y) * 0.12, o.pos.y + 0.60, o.pos.z + lz * s * 0.16 + Math.cos(y) * 0.12);
        if (a.t > 0.5) { a.lh = s > 0 ? h : null; a.rh = s > 0 ? null : h; }
      },
      end(b, L, a) { const v = a.who && a.who.life && a.who.life.act; if (v && v.arm === b) v.arm = null; },
    },

    // out of breath: stopped, the hands on the knees, till it comes back
    blown: {
      pose: null, stands: true,
      think(b, L, a) { if (threat(b) > 0.42 || C.T > a.till || b._scare && C.T - b._scare.t < 1) stop(b, true); return true; },
      step(b, L, a, dt) { a.row = "svBlown"; a.speed = 0; L.air = Math.min(1, L.air + dt * (0.09 + 0.10 * L.fit)); if (C.T > (a.brT || 0)) { a.brT = C.T + 0.62; a.in = !a.in; if (heard(b, 5) && CBZ.breath) CBZ.breath(0.45, a.in); } },
    },

    /* THIS WAY: stopped, the arm out at it, calling. Whoever is near and still
       staring has heard; the ones with no idea of their own go with him. */
    rally: {
      pose: null, stands: true,
      think(b, L, a) {
        if (!C.adv || C.T > a.till || threat(b) > 0.55) { stop(b, true); return true; }
        if (a.t > 0.5 && !a.done) { a.done = true; heed(b, L); }
        return true;
      },
      step(b, L, a, dt) {
        a.row = "svLead"; a.speed = 0; faceTo(b, a.x, a.z, dt, 5);
        const ch = b.char; if (!ch) return;
        const dx = a.x - b.pos.x, dz = a.z - b.pos.z, d = Math.hypot(dx, dz) || 1, q = Math.max(0, Math.sin(a.t * 5.2));      // out at it, and beckons
        (ch._svR || (ch._svR = vec())).set(b.pos.x + dx / d * (3 - 2.2 * q), b.pos.y + 1.62 + 0.25 * q, b.pos.z + dz / d * (3 - 2.2 * q));
      },
      end(b) { clearHands(b.char); },
    },

    // it is over, and somebody at home does not know it
    tell: {
      pose: null, stands: true,
      think(b, L, a) { if (threat(b) > 0.35 || C.adv && a.t > 3 || C.T > a.till) stop(b, true); else if (a.t > 1.6 && C.T > (a.sayT || 0)) { a.sayT = C.T + 5.5; say(b, of(SAY.home, hmix(L.hid, C.seq))); } return true; },
      step(b, L, a, dt) { a.row = "svTell"; a.speed = 0; a.yaw = a.yaw == null ? b.group.rotation.y : a.yaw; const y = a.yaw + Math.sin(a.t * 0.45 + L.seed * 6) * 0.7; faceTo(b, b.pos.x + Math.sin(y), b.pos.z + Math.cos(y), dt, 1.1); },
    },

    // holding on to each other
    hug: {
      pose: null, held: true, stands: true,
      think(b, L, a) { if (!up(a.who) || threat(b) > 0.45 || C.T > a.till) stop(b, true); return true; },
      step(b, L, a, dt) {
        const o = a.who, dx = b.pos.x - o.pos.x, dz = b.pos.z - o.pos.z, d = Math.hypot(dx, dz) || 1, want = 0.36;
        put(b, b.pos.x + dx / d * (want - d) * 0.5, b.pos.z + dz / d * (want - d) * 0.5, dt, 7); faceTo(b, o.pos.x, o.pos.z, dt, 6);
        a.row = "svHug"; a.speed = 0;
        const ch = b.char; if (!ch || d > 0.9) { clearHands(ch); return; }
        const fx = -dx / d, fz = -dz / d, lx = fz, lz = -fx, hi = L.seed > o.life.seed;
        (ch._svL || (ch._svL = vec())).set(o.pos.x + fx * 0.13 + lx * 0.05, o.pos.y + (hi ? 1.30 : 1.02), o.pos.z + fz * 0.13 + lz * 0.05);
        (ch._svR || (ch._svR = vec())).set(o.pos.x + fx * 0.13 - lx * 0.05, o.pos.y + (hi ? 1.16 : 1.10), o.pos.z + fz * 0.13 - lz * 0.05);
      },
      end(b) { clearHands(b.char); },
    },
  };
  function clearHands(ch) { if (ch) { ch._svL = ch._svR = null; } }
  // the wrists of the one on the ground, in the hands of the one who drags him: one place for both of them
  function grip(h, o, into, l, r) {
    if (!into || !o) return;
    const dx = o.pos.x - h.pos.x, dz = o.pos.z - h.pos.z, d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d, y = h.pos.y + 0.56;
    (into[l] || (into[l] = vec())).set(h.pos.x + nx * 0.50 + nz * 0.10, y, h.pos.z + nz * 0.50 - nx * 0.10);
    (into[r] || (into[r] = vec())).set(h.pos.x + nx * 0.50 - nz * 0.10, y, h.pos.z + nz * 0.50 + nx * 0.10);
  }
  // away from it: where the danger falls off, else to his own way out
  function heading(b, a) {
    const f = CBZ.disasters.fleeVector ? CBZ.disasters.fleeVector(b.pos.x, b.pos.z) : null;
    let x = f ? f.x : 0, z = f ? f.z : 0;
    if (Math.hypot(x, z) < 0.05) { const w = b.plan && b.plan.wps && b.plan.wps[b.plan.wi]; if (w) { x = w.x - b.pos.x; z = w.z - b.pos.z; } else { x = -Math.sin(b.group.rotation.y); z = -Math.cos(b.group.rotation.y); } }
    const m = Math.hypot(x, z) || 1; a.dx = x / m; a.dz = z / m;
  }
  // who he is with changes what he does: everybody in earshot of somebody who knows
  function heed(b, L) {
    const bots = CBZ.bots;
    for (let i = 0; i < bots.length; i++) {
      const o = bots[i], M = o.life;
      if (o === b || o.dead || !M || M.act || M.sup || dist(o.pos, b.pos) > 12 || !up(o)) continue;
      const stood = o._seenEp !== C.ep || C.T < (o._reactT || 0) || C.T < M.ignT;
      if (!stood && !(o._mode === 2 || !o.plan && C.adv.kind !== "away")) continue;       // (he has made his own mind up)
      M.ignT = 0; M.gawkT = 0; if (o._seenEp === C.ep) o._reactT = Math.min(o._reactT, C.T + 0.25 + 1.1 * M.seed);
      N.heeded++;
      if (!(M.bond && leadOf(M.bond) !== o) && b.plan && !b.plan.exit && hmix(M.hid, C.ep * 19 + 3) < 0.35 + 0.5 * (1 - S.skillOf(o))) S.copyPlan(o, b, 3.2);
    }
  }
  function heard(b, r) { const p = CBZ.player && CBZ.player.pos; return !!p && Math.hypot(b.pos.x - p.x, b.pos.z - p.z) < r; }
  const depthAt = (b) => Math.max(0, S.waterDepth(b.pos.x, b.pos.z) - (b._lift || 0));

  // ---- the air round him ------------------------------------------------------
  const _w0 = { x: 0, z: 1, speed: 0 };
  function windAt(b) {
    if (C.id === "hurricane" && C.live && CBZ.hurricane && CBZ.hurricane.windAt) return CBZ.hurricane.windAt(b.pos.x, b.pos.z);
    if (C.id === "tornado" && C.live && CBZ.tornado && CBZ.tornado.at) {
      const f = CBZ.tornado.at(b.pos.x, b.pos.z, b.pos.y + 1), s = f ? f.gust || 0 : 0;
      _w0.speed = s; _w0.x = s > 0.1 ? f.vx / s : 0; _w0.z = s > 0.1 ? f.vz / s : 1; return _w0;
    }
    const w = CBZ.weatherWind ? CBZ.weatherWind() : null;
    if (!w || !(w.speed > 0)) { _w0.speed = 0; return _w0; }
    const m = Math.hypot(w.x, w.z) || 1; _w0.x = w.x / m; _w0.z = w.z / m; _w0.speed = w.speed; return _w0;
  }
  function smokeAt(b, up) { const A = CBZ.smokeAir; return A && A.list && A.list.length ? A.thick(b.pos.x, b.pos.y + up, b.pos.z) : 0; }
  // something rooted that two arms go round: a live tree, a pole
  const _an = { x: 0, z: 0, r: 0 };
  function anchorNear(x, z, reach) {
    const A = CBZ.surv && CBZ.surv.arena, T = A && A.flammable;
    let best = reach * reach, hit = false;
    if (T) for (let i = 0; i < T.length; i++) {
      const t = T[i]; if (t.burning || t.burnt) continue;
      const dx = t.x - x; if (dx > reach || dx < -reach) continue;
      const dz = t.z - z, d2 = dx * dx + dz * dz;
      if (d2 < best && (!t.trunk || t.trunk.visible !== false && Math.abs(t.trunk.rotation.x) + Math.abs(t.trunk.rotation.z) < 0.5)) { best = d2; hit = true; _an.x = t.x; _an.z = t.z; _an.r = t.palm ? 0.15 : 0.19; }
    }
    const P = CBZ.quake && CBZ.quake.poleNear ? CBZ.quake.poleNear(x, z, reach) : null;
    if (P) { const d2 = (P.x - x) * (P.x - x) + (P.z - z) * (P.z - z); if (d2 < best) { hit = true; _an.x = P.x; _an.z = P.z; _an.r = 0.14; } }
    return hit ? _an : null;
  }
  function takeHold(b, an, water) {
    const L = b.life; N.clung++;
    const a = start(b, "cling", { x: an.x, z: an.z, r: an.r, water: !!water, till: C.T + 4 + 6 * hmix(L.hid, C.seq), grip: 18 + 26 * hmix(L.hid, 61) * (0.6 + 0.6 * S.skillOf(b)), lh: vec(), rh: vec(), sayT: C.T + 0.8 + 2 * L.seed });
    a.lh.set(an.x, b.pos.y + 1.2, an.z); a.rh.copy(a.lh);
    return a;
  }

  // ============================================================
  //  WHO THEY BELONG TO
  // ============================================================
  function begin(bots) {
    reset();
    for (let i = 0; i < bots.length; i++) born(bots[i]);
    // dealt by hash: the same people belong together on every machine
    const men = [], women = [];
    const deck = bots.slice().sort((a, b) => hmix(a.life.hid, 71) - hmix(b.life.hid, 71));
    for (const b of deck) (b._spec && b._spec.build === "f" ? women : men).push(b);
    const take = (l, m) => (l.length ? l.pop() : m.pop());
    const n = Math.min(1, bots.length / 99);
    for (let i = 0; i < Math.round(14 * n) && men.length && women.length; i++) tie("couple", [men.pop(), women.pop()]);
    for (let i = 0; i < Math.round(4 * n) && men.length + women.length > 3; i++) tie("family", [take(men, women), take(women, men), take(i & 1 ? men : women, i & 1 ? women : men)]);
    for (let i = 0; i < Math.round(7 * n) && men.length + women.length > 2; i++) { const l = i & 1 ? men : women, m = i & 1 ? women : men; tie("friends", [take(l, m), take(l, m)]); }
  }
  function born(b) {
    const hid = S.hidOf(b);
    b.life = { hid: hid, seed: hmix(hid, 51), act: null, go: null, then: null, pose: null, pace: 1, face: null, glance: null, bond: null, side: 1, ep: -1, kind: null, ignT: 0, exT: 0, hp: b.hp, limp: 0, limpSide: 1, thinkT: 0, knockT: -99, wasBusy: false, sup: null, lame: 0,
      clingT: 0, lowT: 0, hideT: 0, callT: 0, lastOut: 0, role: -1, planOf: null, fallT: -99, apart: false, metT: -99, saw: false, gone: false, stash: null, phone: null };
    const L = b.life, sp = b._spec, W = CBZ.survWear;
    L.old = !!(sp && sp.fit && W && W.old && W.old(sp.fit));
    L.fit = L.old ? 0.05 + 0.25 * hmix(hid, 67) : 0.30 + 0.70 * hmix(hid, 67);
    L.air = 1; L.stumT = 0; L.stumAt = -1; L.rallyEp = L.blownEp = 0; L.gawkT = 0; L.coughT = 0; L.guard = null;
    if (b.char) b.char._svP = L.seed * 6.283;
    return L;
  }
  function tie(kind, m) {
    const a = m[0];
    const bond = { kind: kind, m: m, lead: a, known: false };
    bonds.push(bond); N.bonds++;
    // the cooler head goes first
    for (const b of m) if (S.skillOf(b) > S.skillOf(bond.lead)) bond.lead = b;
    const L = bond.lead, last = L.name.split(" ")[1], yaw = L.group.rotation.y;
    let s = 1;
    for (const b of m) {
      b.life.bond = bond;
      if (b === L) continue;
      b.life.side = s;
      if (kind !== "friends") b.name = first(b) + " " + last;
      b.pos.x = L.pos.x + Math.cos(yaw) * 0.8 * s; b.pos.z = L.pos.z - Math.sin(yaw) * 0.8 * s;
      b.pos.y = CBZ.surv.floorAt(b.pos.x, b.pos.z); b.group.rotation.y = yaw; b.target.set(b.pos.x, 0, b.pos.z);
      s = -s;
    }
  }
  function leadOf(bond) {
    if (bond.lead && !bond.lead.dead) return bond.lead;
    let best = null;
    for (const b of bond.m) if (!b.dead && (!best || S.skillOf(b) > S.skillOf(best))) best = b;
    return (bond.lead = best);
  }
  // the other one of his: whoever of them is nearest and alive
  function mateOf(b) {
    const B = b.life.bond; if (!B) return null;
    let best = null, bd = 1e9;
    for (const o of B.m) { if (o === b || o.dead) continue; const d = dist(o.pos, b.pos); if (d < bd) { bd = d; best = o; } }
    return best;
  }

  // ============================================================
  //  ONE THINK. true = what he does next is decided here.
  // ============================================================
  function go(b, o) { b.life.go = o; o.t0 = C.T; o.till = o.till || C.T + 14; return true; }
  function dropGo(L) { const o = L.go; L.go = null; if (o && o.fail) o.fail(); }
  function walkTo(b, x, z, run) { b.target.set(x, 0, z); b.state = run ? "flee" : "move"; b.urg = run ? 0.5 : 0.2; b.pause = 0; b._lookX = null; }
  function stand(b) { b.target.set(b.pos.x, 0, b.pos.z); b.state = "look"; b._lookX = null; b.urg = 0; b.pause = 0; }

  function think(b) {
    if (!on()) return false;
    const L = b.life || born(b), T = C.T;
    // what has been done to him since
    const lost = L.hp - b.hp; L.hp = b.hp;
    if (L.wasBusy) { L.wasBusy = false; L.upT = T; }
    if (lost > 11 && b.hp < 66) { L.limp = Math.max(L.limp, clamp((74 - b.hp) / 62, 0.25, 0.9)); if (!b._inj && !L.lame) L.limpSide = hmix(L.hid, 83) < 0.5 ? -1 : 1; }
    else if (L.limp > L.lame) L.limp = Math.max(L.lame, L.limp - 0.012 * (T - L.thinkT));      // (lame: a leg that was broken stays that way)
    // his wind: a run spends it, by how fit he is, and anything slower gives it back
    const went = clamp(T - L.thinkT, 0, 0.5), v = b.speed || 0;
    L.air = clamp(L.air + (v > 3 ? -(0.020 + 0.052 * (1 - L.fit)) * v / 4.5 : 0.05 + 0.07 * L.fit) * went, 0, 1);
    L.thinkT = T;

    const a = L.act;
    if (a) { const D = ACT[a.k]; const held = D.think ? D.think(b, L, a) : true; if (held && L.act) { b.state = "act"; b.urg = 0; b.pause = 0; b.target.set(b.pos.x, 0, b.pos.z); } return held; }
    if (L.then) { const f = L.then; L.then = null; f(); if (L.act) return true; }
    if (b._svc) { L.pose = null; L.pace = 1; L.face = L.glance = L.guard = null; stand(b); return true; }      // (on a job, between two steps of it: systems/surv_crew.js has him)

    L.pose = null; L.pace = 1; L.face = null; L.glance = null; L.guard = null;
    if (L.sup) return leading(b, L);

    // DOWN AND NOT GETTING FAR: who comes up out of a bad knock on his last legs sits down again
    if (T - (L.upT || -9) < 0.6 && b.hp < 46 && !b.swim && hmix(L.hid, Math.floor(L.knockT * 3)) < 0.72) { L.upT = -9; N.sat++; hurtSit(b, { light: true, wait: 0.6 }); return true; }

    if (conditions(b, L, T)) return true;
    const scared = b._scare && T - b._scare.t < b._scare.hold || S.broken(b);
    if (scared) { dropGo(L); return false; }
    // nothing left in him: stops where it will let him
    if (L.air < (b.state === "hide" ? 0.55 : 0.10) && !b.swim && !L.go && L.blownEp !== C.ep + (b.state === "hide" ? 0.5 : 0) && threat(b) < 0.3) { L.blownEp = C.ep + (b.state === "hide" ? 0.5 : 0); N.blown++; start(b, "blown", { till: T + 2.6 + 3.2 * (1 - L.fit) }); return true; }
    if (errand(b, L, T)) return true;
    if (C.adv && reaction(b, L, T)) return true;
    if (C.adv && rally(b, L, T)) return true;
    if (L.bond && together(b, L, T)) return true;
    if (help(b, L, T)) return true;
    // a look over the shoulder at what is behind him
    if (C.live && !L.pose && !L.glance && v > 2.5 && hmix(L.hid, Math.floor(T / 2.2) * 3 + 8) < 0.34) {
      const f = CBZ.disasters.fleeVector ? CBZ.disasters.fleeVector(b.pos.x, b.pos.z) : null;
      if (f && (f.x || f.z)) { const q = L.back || (L.back = { pos: { x: 0, z: 0 } }); q.pos.x = b.pos.x - f.x * 14; q.pos.z = b.pos.z - f.z * 14; L.glance = q; }
    }
    if (!C.adv) return C.calm ? after(b, L, T) : false;
    if (b.state === "hide") hiding(b, L, T);
    return false;
  }

  // ---- what the disaster does to a body on its feet ---------------------------
  function conditions(b, L, T) {
    if (b._quakeDuck || b._qkBrace) { const m = L.bond && leadOf(L.bond) === b ? mateOf(b) : null; N.covered++; start(b, "cover", { till: T + 2, mate: m && dist(m.pos, b.pos) < 2 ? m : null }); return true; }
    // his foot catches: he has it back in three steps, or he has not
    if (T < L.stumT) { L.pose = "svStumble"; L.pace *= 0.6; return false; }
    if ((b.speed || 0) > 3.3 && !b.wet && !b.swim) {
      const slot = Math.floor(T / 2);
      if (slot !== L.stumAt) {
        L.stumAt = slot;
        const r = hmix(L.hid, slot * 7 + 11), p = 0.010 + 0.045 * (1 - L.air) + 0.16 * C.shake + (L.old ? 0.03 : 0) + 0.05 * L.limp;
        if (r < p * 0.28 && T - L.fallT > 14 && CBZ.body) {
          const y = b.group.rotation.y; L.fallT = T; N.fell++;
          CBZ.body.knockdown(b, { dir: { x: Math.sin(y), z: Math.cos(y) }, force: 1.5, t: 1.1 });
          if (b.hp > 22) CBZ.surv.hurt(b, 2 + 5 * hmix(L.hid, slot), { cause: "a bad fall", fromX: b.pos.x - Math.sin(y), fromZ: b.pos.z - Math.cos(y) });
          return true;
        }
        if (r < p) { L.stumT = T + 0.9; N.stumbled++; L.pose = "svStumble"; return false; }
      }
    }
    // a door is two people wide
    const s = b.plan && b.plan.s;
    if (doors && s && b.state !== "hide" && C.adv) {
      const dx = b.pos.x - s.out.x, dz = b.pos.z - s.out.z, d = Math.hypot(dx, dz), n = doors[s.i];
      if (d < 3 && n >= 6) {
        L.pose = "svPress"; L.pace = clamp(1.15 - n * 0.07, 0.42, 0.75);
        const slot = Math.floor(T / 1.5);
        if (slot !== L.pressAt) {
          L.pressAt = slot;
          const r = hmix(L.hid, slot * 5 + 7);
          if (r > 0.6) say(b, of(SAY.press, r));
          // the press takes somebody's legs: the ones with the least of them
          if (n >= 8 && T - L.fallT > 9 && r < 0.05 + 0.10 * (1 - S.skillOf(b)) && CBZ.body) {
            L.fallT = T; N.trampled++;
            CBZ.body.knockdown(b, { dir: { x: -dx / (d || 1), z: -dz / (d || 1) }, force: 2.2, t: 1.7 });
            CBZ.surv.hurt(b, 5 + 9 * hmix(L.hid, slot), { cause: "trampled at the door", fromX: b.pos.x + dx, fromZ: b.pos.z + dz });
            return true;
          }
        }
      }
    }
    if (b.swim) return catching(b, L, T);
    // up his thighs: the arms come up out of it
    if (b.wet) { const d = depthAt(b); if (d > 0.42) { L.pose = "svWade"; if (b.char) b.char._svK = clamp((d - 0.35) / 0.65, 0, 1); return false; } }
    // the ground goes from side to side under him
    if (C.shake > 0.14) { L.pose = "svBalance"; L.pace *= 1 - 0.45 * Math.min(1, C.shake); if (b.char) b.char._svK = clamp(C.shake * 1.5, 0.2, 1); if (threat(b) < 0.42) return false; }
    if (!C.adv && !C.wind && !C.smoke && !C.cold) return false;
    const inside = S.shelterAt(b.pos.x, b.pos.z);
    // SMOKE, wherever it is
    if (C.smoke) {
      const k = smokeAt(b, 1.45);
      if (k > 0.42 && T - (L.offT || -9) > 1.2 && !b.wet) { N.crawled++; start(b, "crawl", { thick: k, lookT: T + 0.5 }); return false; }
      if (k > 0.10) { L.pose = "svSleeve"; L.pace *= 0.86; if (b.char) b.char._svK = clamp(k * 1.6, 0, 1); hack(b, L, T, k); return false; }
    }
    if (inside) return false;
    if (C.wind) {
      const w = windAt(b), v = w.speed;
      if (v > 12) {
        const k = clamp((v - 12) / 24, 0, 1), y = b.group.rotation.y, f = w.x * Math.sin(y) + w.z * Math.cos(y);
        L.pose = "svWind"; L.windK = k; L.wx = w.x; L.wz = w.z; L.pace *= 1 - 0.38 * k * Math.max(0, -f) + 0.12 * k * Math.max(0, f);
        if (v > 24 && !(b.plan && b.plan.s && Math.hypot(b.pos.x - b.plan.s.out.x, b.pos.z - b.plan.s.out.z) < 6)) {
          if (T > L.clingT) {
            const slot = Math.floor(T / 3); L.clingT = T + 1.2;
            const an = hmix(L.hid, slot * 3 + 1) < 0.7 ? anchorNear(b.pos.x, b.pos.z, 4.2) : null;
            if (an) {
              const d = Math.hypot(an.x - b.pos.x, an.z - b.pos.z);
              if (d < 1.1) { takeHold(b, an, false); return true; }
              const ax = an.x, az = an.z, ar = an.r;
              return go(b, { x: ax, z: az, r: 0.95, run: true, till: T + 4, then() { takeHold(b, { x: ax, z: az, r: ar }, false); } });
            }
          }
          if (T > L.lowT) { L.lowT = T + 6 + 5 * L.seed; if (hmix(L.hid, Math.floor(T)) < 0.45) { start(b, "low", { till: T + 1.8 + 2.4 * L.seed }); return true; } }
        }
        return false;
      }
    }
    if (C.cold && (b._blzExp == null || b._blzExp > 0.35)) { L.pose = "svCold"; L.pace *= 0.86; if (b.char) b.char._svK = clamp(0.35 + (b._blzCold || 0), 0, 1); return false; }
    if (C.live && FALLS[C.id]) {
      if (T > (L.duckAt || 0)) { L.duckAt = T + 0.5; L.duck = threat(b) > 0.42; }
      if (L.duck) {
        // the one with the cooler head has his arm over the other one's
        const m = L.bond && leadOf(L.bond) === b ? mateOf(b) : null;
        if (m && dist(m.pos, b.pos) < 1.35 && up(m) && !m.life.act && !m.swim) { if (L.pose !== "shield") N.shielded++; L.pose = "shield"; L.guard = m; } else L.pose = "svDuck";
      }
    }
    return false;
  }
  // the cough, where you can hear it
  let hackAt = -9;
  function hack(b, L, T, k) {
    if (T < L.coughT) return;
    L.coughT = T + 1.6 + 4 * hmix(L.hid, Math.floor(T)) * (1.3 - clamp(k, 0, 1));
    const p = CBZ.player && CBZ.player.pos; if (!p || !CBZ.cough || T - hackAt < 0.5) return;
    const d = Math.hypot(b.pos.x - p.x, b.pos.z - p.z); if (d > 24) return;
    hackAt = T; CBZ.cough(clamp(k, 0.2, 1), !!(b._spec && b._spec.build === "f"), d);
  }
  const FALLS = { meteor: 1, volcano: 1, quake: 1, storm: 0, hail: 1 };

  /* CARRIED PAST A TREE: he gets hold of it. (disasters.js carries him; this
     only looks for something in reach.) */
  function catching(b, L, T) {
    if (T < L.clingT || !C.adv && !b._survSwim) return false;
    const an = anchorNear(b.pos.x, b.pos.z, 1.9);
    if (!an) return false;
    if (depthOf(an.x, an.z) > 3.6) return false;                                // it is under
    for (const o of CBZ.bots) if (o !== b && o.life && o.life.act && o.life.act.k === "cling" && Math.hypot(o.life.act.x - an.x, o.life.act.z - an.z) < 0.4) { L.clingT = T + 0.8; return false; }
    takeHold(b, an, true); return true;
  }
  const depthOf = (x, z) => Math.max(0, S.waterDepth(x, z));
  // floodActors (systems/disasters.js) asks before it carries him: true = he is holding on
  function water(b, cu, cv) {
    const a = b.life && b.life.act;
    if (!a) return false;
    if (a.k === "hauled") return true;
    if (a.k !== "cling") return false;
    if (!a.water) { a.water = true; a.sayT = C.T + 1; }
    const sp = Math.hypot(cu, cv); a.flow = sp; if (sp > 0.15) { a.fx = cu / sp; a.fz = cv / sp; }
    b._survLX = b.pos.x; b._survLZ = b.pos.z;
    return true;
  }

  // ---- somewhere he is going for somebody --------------------------------------
  function errand(b, L, T) {
    const o = L.go; if (!o) return false;
    if (T > o.till || o.who && o.gone && o.gone() || o.shy && threat(b) > o.shy) { dropGo(L); return false; }
    if (o.who) { o.x = o.who.pos.x; o.z = o.who.pos.z; }
    const d = Math.hypot(o.x - b.pos.x, o.z - b.pos.z);
    if (d < (o.r || 0.9)) { L.go = null; o.then(); return true; }
    walkRound(b, o.x, o.z, o.run); if (o.pose) L.pose = o.pose;
    return true;
  }
  /* round the corners of the houses, not into the side of one: the crews' own
     way of finding it (systems/surv_crew.js route), one new way a frame for
     everybody together. */
  let ways = 0;
  function walkRound(b, x, z, run) {
    const L = b.life, K = CBZ.survCrew; let W = L.way;
    if (!K || !K.route || Math.hypot(x - b.pos.x, z - b.pos.z) < 5 || K.sees(b.pos.x, b.pos.z, x, z)) { L.way = null; return walkTo(b, x, z, run); }
    if (!W || Math.hypot(W.x - x, W.z - z) > 3 || C.T > W.t + 14) {
      if (ways <= 0) { if (!W) return walkTo(b, x, z, run); }
      else { ways--; W = L.way = { x: x, z: z, t: C.T, R: K.route(b.pos.x, b.pos.z, x, z), i: 0 }; }
    }
    const R = W.R; while (W.i < R.length - 1 && (Math.hypot(R[W.i].x - b.pos.x, R[W.i].z - b.pos.z) < 0.9 || K.sees(b.pos.x, b.pos.z, R[W.i + 1].x, R[W.i + 1].z))) W.i++;
    walkTo(b, R[W.i].x, R[W.i].z, run);
  }

  // ============================================================
  //  TOGETHER
  // ============================================================
  function together(b, L, T) {
    const B = L.bond, me = leadOf(B) === b, mate = me ? mateOf(b) : leadOf(B);
    // ONE OF THEM IS DEAD
    if (!L.saw) for (const o of B.m) if (o.dead && dist(o.pos, b.pos) < 24) {
      L.saw = true; N.grieved++;
      say(b, first(o) + "!", true);
      const near = dist(o.pos, b.pos) < 14;
      if (near && threat(b) < 0.5) return mourn(b, o, T);
      L.lost = o; L.pose = "gasp"; L.gaspT = T + 1.3;
    }
    if (T < (L.gaspT || 0)) { stand(b); L.pose = "gasp"; L.face = L.lost ? Math.atan2(L.lost.pos.x - b.pos.x, L.lost.pos.z - b.pos.z) : null; return true; }
    if (!L.saw && C.calm && !b.plan) for (const o of B.m) if (o.dead && !o.culled && dist(o.pos, b.pos) < 90) { if (T > L.callT) { L.callT = T + 5; N.called++; say(b, first(o) + "!", true); } walkTo(b, o.pos.x, o.pos.z, false); return true; }
    if (!mate) return false;
    const d = dist(b.pos, mate.pos), ML = mate.life;
    if (d > 13) L.apart = true;
    // she has been taken in at the camp: he goes and sits with her (modes/surv_camp.js)
    if (!C.adv && (mate._svc === "camp" || mate._svc === "patient") && CBZ.survCamp && CBZ.survCamp.send(b, 0, mate)) return true;
    // ONE IS HURT, CAUGHT OR IN THE WATER: the other goes back
    if (needsHelp(mate) && d < 34 && threat(mate) < (B.kind === "friends" ? 0.62 : 0.86) && T > (L.backT || 0)) {
      L.backT = T + 6;
      if (d > 5) N.wentBack++;
      if (offer(b, mate, true)) { if (d > 3) say(b, first(mate) + "!", true); return true; }
    }
    // FOUND
    if (d < 1.35 && L.apart && T - L.metT > 25 && up(mate) && !ML.act && !mate._svc && !mate._aboard && !b.swim && threat(b) < 0.3 && (b.state === "hide" || !C.live)) {
      L.apart = ML.apart = false; L.metT = ML.metT = T; N.hugs++;
      const till = T + 3.4 + 2.5 * L.seed; start(b, "hug", { who: mate, till: till }); start(mate, "hug", { who: b, till: till });
      say(b, of(SAY.found, L.seed), true); return true;
    }
    if (me) return leadThink(b, L, mate, d, T);

    // ---- the one who follows ----
    if (C.adv && (b._seenEp !== C.ep || T < (b._reactT || 0))) return false;       // (his own first seconds)
    if (!C.adv && d > 12 && C.calm) return seek(b, L, mate, d, T);
    if (d > 45 || !up(mate) || mate._aboard) return false;
    // the same shelter: his own way in, the other's plan
    if (C.adv) {
      if (mate.plan && !mate.plan.exit && mate.plan !== L.planOf && T > mate._reactT && d < 26) {
        L.planOf = mate.plan;
        if (S.copyPlan(b, mate)) { b._reactT = Math.min(b._reactT || 0, T); if (hmix(L.hid, C.ep) < 0.4) say(mate, of(SAY.pull, ML.seed)); }
      }
      if (b.plan && !b.plan.exit) { L.pace *= keepUp(b, mate, d); return false; }
      // the other one is still stood there staring at it: comes and gets him
      if (mate.state === "look" && T < (mate._reactT || 0)) {
        if (d > 1.5) { walkTo(b, mate.pos.x, mate.pos.z, true); return true; }
        stand(b); L.face = Math.atan2(mate.pos.x - b.pos.x, mate.pos.z - b.pos.z);
        if (L.gotEp !== C.ep) { L.gotEp = C.ep; L.gotT = T + 1.2; say(b, of(SAY.turn, L.seed), true); }
        if (T > L.gotT) mate._reactT = T;                                          // ..and he goes
        return true;
      }
    }
    // beside him, on his own side, at his pace
    const y = mate.group.rotation.y, v = mate.speed || 0, s = L.side * 0.76, px = mate.pos.x + Math.cos(y) * s + Math.sin(y) * v * 0.55, pz = mate.pos.z - Math.sin(y) * s + Math.cos(y) * v * 0.55;
    if (mate.life.act && mate.life.act.k !== "rise") { if (d < 1.6) { stand(b); L.face = Math.atan2(mate.pos.x - b.pos.x, mate.pos.z - b.pos.z); return true; } walkTo(b, mate.pos.x, mate.pos.z, false); return true; }
    if (v < 0.25 && d < 1.7) { stand(b); L.face = Math.atan2(mate.pos.x - b.pos.x, mate.pos.z - b.pos.z); chat(b, L, T); return true; }
    const run = mate.state === "flee" || mate.state === "panic";
    walkTo(b, px, pz, run || d > 9); b.urg = run ? mate.urg || 0.4 : d > 9 ? 0.2 : 0;
    if (!run && d <= 9) b.state = "wander";
    L.pace *= keepUp(b, mate, d);
    b.pause = Math.max(b.pause, 0.2);
    return true;
  }
  function keepUp(b, mate, d) {
    const own = b.baseSpeed * (b.state === "flee" ? 1.55 + 0.6 * (b.urg || 0) : b.state === "move" ? 1.25 : 1), v = mate.speed || 0;
    const y = mate.group.rotation.y, ahead = (b.pos.x - mate.pos.x) * Math.sin(y) + (b.pos.z - mate.pos.z) * Math.cos(y);
    if (v < 0.3) return 1;
    return clamp((v - ahead * 0.9) / Math.max(0.5, own), 0.45, 1.25);
  }
  function chat(b, L, T) { if (!C.adv && !C.calm && hmix(L.hid, Math.floor(T / 5)) < 0.45) L.pose = "talk"; }

  function leadThink(b, L, mate, d, T) {
    if (C.adv && b.state !== "hide") {
      if (d < 2.2) return false;
      const danger = threat(b);
      if (d < 7) { L.pace *= 0.74; L.glance = mate; return false; }
      if (d < 34 && danger < 0.55 && up(mate) && !mate.swim) {
        // stops, turns round, calls, waves him in
        L.glance = mate; stand(b); L.face = Math.atan2(mate.pos.x - b.pos.x, mate.pos.z - b.pos.z);
        L.pose = hmix(L.hid, Math.floor(T / 2.5)) < 0.5 ? "svWave" : "svCall";
        if (T > L.callT) { L.callT = T + 3.5; N.called++; say(b, first(mate) + "!", true); }
        if (L.waitEp !== C.ep) { L.waitEp = C.ep; L.waitT = 0; }
        if ((L.waitT += T - (L.waitAt > T - 0.4 ? L.waitAt : T)) < 7) { L.waitAt = T; return true; }          // (he waits, not for ever)
      }
      return false;
    }
    if (C.adv) return false;
    if (C.calm && d > 12) return seek(b, L, mate, d, T);
    if (d > 2.6) L.pace *= d > 6 ? 0.5 : 0.75;
    else if (b.speed < 0.25 && d < 1.7) { L.face = Math.atan2(mate.pos.x - b.pos.x, mate.pos.z - b.pos.z); chat(b, L, T + 2.5); }
    return false;
  }
  // it is over and she is not here: walks, stops, calls
  function seek(b, L, mate, d, T) {
    const u = (T * 0.16 + L.seed) % 1;
    if (T > L.callT && d < 90) { L.callT = T + 4 + 2 * L.seed; N.called++; say(b, first(mate) + "!", true); }
    if (u < 0.34 && d > 7) { stand(b); L.pose = u < 0.16 ? "svSearch" : "svCall"; L.face = b.group.rotation.y + Math.sin(T * 0.8 + L.seed * 6) * 0.5; return true; }
    walkTo(b, mate.pos.x, mate.pos.z, d < 25); if (d >= 25) b.state = "move";
    return true;
  }
  function mourn(b, o, T) {
    const L = b.life, at = lieOf(o), side = hmix(L.hid, 5) < 0.5 ? 1 : -1;
    return go(b, { x: at.x + at.nx * 0.62 * side, z: at.z + at.nz * 0.62 * side, r: 0.65, run: true, shy: 0.6, till: T + 12, then() {
      const p = lieOf(o); start(b, "beside", { who: o, ax: p.x, az: p.z, till: C.T + 12 + 10 * L.seed });
      L.cover = o;
    } });
  }

  // ============================================================
  //  WHO KNOWS
  // ============================================================
  function rally(b, L, T) {
    if (L.rallyEp === C.ep || b._seenEp !== C.ep || T < (b._reactT || 0) || b.swim || b.state === "hide") return false;
    const away = C.adv.kind === "away";
    if (!away && !(b.plan && !b.plan.exit)) return false;                       // (he is only just working it out)
    L.rallyEp = C.ep;
    if (b._mode !== 0 || S.skillOf(b) < 0.6 || hmix(L.hid, C.ep * 13 + 2) > 0.62 || threat(b) > 0.4) return false;
    // somebody to say it to
    let n = 0; const bots = CBZ.bots;
    for (let i = 0; i < bots.length && n < 2; i++) { const o = bots[i]; if (o !== b && !o.dead && dist(o.pos, b.pos) < 12) n++; }
    if (n < 2) return false;
    const w = b.plan && b.plan.wps && b.plan.wps[b.plan.wps.length - 1], h = {}; if (!w) heading(b, h);
    N.led++; say(b, of(LEAD[C.adv.kind] || LEAD.away, hmix(L.hid, C.ep)), true);
    start(b, "rally", { x: w ? w.x : b.pos.x + h.dx * 10, z: w ? w.z : b.pos.z + h.dz * 10, till: T + 1.9 + 0.9 * L.seed });
    return true;
  }

  // ============================================================
  //  THE FIRST SECONDS
  // ============================================================
  function reaction(b, L, T) {
    if (L.ep !== C.ep) {
      L.ep = C.ep; L.exT = 0; L.planOf = null; L.role = -1; L.saidT = 0;
      const r = hmix(L.hid, C.ep * 17 + 5), sk = S.skillOf(b);
      L.kind = r < 0.13 && sk < 0.8 ? "film" : r < 0.30 ? "point" : r < 0.46 ? "gasp" : r < 0.60 && sk < 0.6 ? "ignore" : r < 0.76 && L.bond ? "turn" : null;
      if (L.kind === "ignore") { L.ignT = T + 2.5 + 4 * L.seed; N.ignored++; }
    }
    // it is nothing: he goes on with what he was doing
    if (T < L.ignT && C.phase !== "active") {
      if (threat(b) > 0.35) L.ignT = 0;
      else { if (b.state !== "wander" && b.state !== "move") { stand(b); b.state = "wander"; } if (!L.saidT && T > L.ignT - 2) { L.saidT = T; say(b, of(SAY.ignore, L.seed)); } return true; }
    }
    if (b._seenEp !== C.ep || T >= b._reactT || b.state !== "look" && !(T < L.gawkT)) return false;
    // he is stood staring at it (survivorbot.js THE STARE)
    if (L.kind === "film") {
      if (!L.exT) { L.exT = T; b._reactT += 3 + 5 * L.seed; N.filmed++; if (L.seed > 0.45 && b._lookX != null) { L.gawkT = T + 2 + 3 * L.seed; N.gawked++; } }
      // ..and some of them go up to it for a better one
      if (T < L.gawkT) { const x = b._lookX - b.pos.x, z = b._lookZ - b.pos.z, m = Math.hypot(x, z) || 1; if (threat(b) < 0.25 && m > 8) { const lx = b._lookX, lz = b._lookZ; walkTo(b, b.pos.x + x / m * 6, b.pos.z + z / m * 6, false); b._lookX = lx; b._lookZ = lz; return true; } L.gawkT = 0; }
      L.pose = "svFilm";
    } else if (L.kind === "point") {
      if (!L.exT) { L.exT = T; N.pointed++; }
      const ch = b.char, x = b._lookX != null ? b._lookX - b.pos.x : Math.sin(b.group.rotation.y), z = b._lookX != null ? b._lookZ - b.pos.z : Math.cos(b.group.rotation.y), m = Math.hypot(x, z) || 1;
      if (ch) (ch._svR || (ch._svR = vec())).set(b.pos.x + x / m * 3, b.pos.y + 1.75, b.pos.z + z / m * 3);
      L.pose = "svPoint";
    } else if (L.kind === "gasp") L.pose = "gasp";
    else if (L.kind === "turn") { const m = mateOf(b); if (m && dist(m.pos, b.pos) < 5) L.face = Math.atan2(m.pos.x - b.pos.x, m.pos.z - b.pos.z); }
    if (!L.saidT && L.kind) { L.saidT = T; const p = L.kind === "point" ? SAY.look : L.kind === "film" ? SAY.film : L.kind === "turn" ? SAY.turn : null; if (p) say(b, of(p, hmix(L.hid, C.ep))); }
    return false;                                            // (the brain keeps the stare and its clock)
  }

  // ---- under a roof, waiting it out ---------------------------------------------
  function hiding(b, L, T) {
    if (!L.hideT || L.hideEp !== C.ep) { L.hideT = T + 0.5 + 2.6 * L.seed; L.hideEp = C.ep; return; }
    if (T < L.hideT || C.phase === "brief" || b._quakeDuck) return;
    const r = hmix(L.hid, C.ep * 3 + 41), cold = C.id === "blizzard";
    if (r < (cold ? 0.85 : 0.55)) { const m = L.bond ? mateOf(b) : null; N.sat++; start(b, "sit", { pose: "knees", hide: true, till: 1e9, near: m && dist(m.pos, b.pos) < 3 ? m : null, yaw: b.group.rotation.y }); b.state = "hide"; }
    else L.hideT = T + 5;
  }

  // ============================================================
  //  THE HURT, AND WHO COMES
  // ============================================================
  /* DOWN WITH IT AND HOLDING IT: the one way anybody here sits hurt. What it
     is, how long he has and what mends it is the wound's (b._inj). again: the
     one he had already, never a new one. */
  function hurtSit(b, o) {
    const A = AID(); let I = b._inj || null;
    if (!I && A && !o.again) I = A.hurt(b, o.why || C.id, null, o.kind, o.light);
    return start(b, "sit", { hurt: true, pose: I && I.kind === "cold" ? "knees" : "hurt", by: o.by || null, sayT: C.T + (o.wait || 1), till: I ? 1e9 : C.T + 13 + 9 * b.life.seed });
  }
  function needsHelp(o) {
    if (o.dead || o._aboard) return false;
    const a = o.life && o.life.act, I = o._inj;
    if (I && I.lying) return I.state === "down" && !I.job && !(I.coming && coming(I.coming));
    if (!a) return false;
    if (hurtA(a)) return !a.by && !(I && (I.job || I.keep));                 // (keep: there is a trolley on its way for him)
    return a.k === "pinned" && a.trap.men.length < 3 || a.k === "cling" && a.water && a.grip > 2 && !a.by;
  }
  // hands on him, and then up and away with him; a sprain nobody can do much for is only the second part
  function tendHim(b, o) {
    const A = AID(), a = o.life.act, kit = b.inventory && b.inventory.medkit;
    const lift = () => { if (up(b) && !b._svc && up(o) && hurtA(o.life.act) && !(o._inj && o._inj.job)) carry(b, o); };
    if (hurtA(a)) a.by = b;
    if (A && o._inj && A.treat(b, o, { slow: kit ? 1.1 : 1.7, kit: !!kit, then(ok) {
      if (!ok || !up(b)) return;
      N.tended++;
      if (!hurtA(o.life && o.life.act)) return;
      say(b, of(SAY.lift, hmix(b.life.hid, C.seq)), true);
      // already under a roof with it going on outside: he is sat back against the wall, and stays there
      if (C.adv && S.shelterAt(o.pos.x, o.pos.z)) start(o, "sit", { pose: "spent", till: C.T + 12 + 8 * o.life.seed });
      else lift();
    } })) return true;
    lift(); return true;
  }
  const DIG = [1.15, -1.15, 0, 1.95, -1.95];
  function digSpot(t, i, out) { const an = t.yaw + Math.PI + DIG[i % DIG.length]; out.x = t.sx + Math.sin(an) * 1.05; out.z = t.sz + Math.cos(an) * 1.05; return out; }
  // on his knees at it (the engine's crew too: modes/surv_fire.js)
  function digAt(b, t) { start(b, "dig", { trap: t }); if (t.men.indexOf(b) < 0) t.men.push(b); }
  function offer(b, o, mine) {
    const L = b.life, a = o.life.act, I = o._inj;
    if (I && I.lying) {                                      // flat on his back and not breathing
      I.coming = b;
      return go(b, { who: o, r: 1.5, run: true, shy: mine ? 0.9 : 0.6, till: C.T + 16, gone: () => o.dead || o._inj !== I || I.state !== "down" || !!I.job, fail() { if (I.coming === b) I.coming = null; }, then() { I.coming = null; tendHim(b, o); say(b, of(SAY.tend, hmix(L.hid, C.seq)), true); } });
    }
    if (a.k === "sit") {
      a.by = b;
      return go(b, { who: o, r: 1.3, run: dist(b.pos, o.pos) > 4, shy: mine ? 0.9 : 0.6, till: C.T + 14, gone: () => o.dead || !o.life.act || o.life.act !== a || !!(I && I.job), fail() { if (a.by === b) a.by = null; },
        then() {
          if (o.dead || o.life.act !== a) return;
          // not here: clear of it first
          if (C.live && depthOf(o.pos.x, o.pos.z) < 0.25 && (threat(o) > 0.34 || smokeAt(o, 0.8) > 0.35)) {
            N.dragged++; const d = { who: o, gone: 0, stuck: 0, dirT: 0, dx: 0, dz: 1 }; heading(b, d);
            start(o, "dragged", { by: b }); start(b, "drag", d); say(b, of(SAY.drag, hmix(L.hid, C.seq)), true); return;
          }
          say(b, of(SAY.tend, hmix(L.hid, C.seq)), true); tendHim(b, o);
        } });
    }
    if (a.k === "pinned") {
      const t = a.trap, q = digSpot(t, t.men.length, {}); t.men.push(b);
      const off = () => { const k = t.men.indexOf(b); if (k >= 0) t.men.splice(k, 1); };
      return go(b, { x: q.x, z: q.z, r: 0.75, run: true, shy: mine ? 0.85 : 0.55, till: C.T + 16, who: null, fail: off, then() { if (t.done) { off(); return; } digAt(b, t); say(b, of(SAY.dig, hmix(L.hid, C.seq)), true); } });
    }
    if (a.k === "cling") return reachFor(b, o, mine);
    return false;
  }
  // from the dry edge: only if there is one within an arm and a bit
  function reachFor(b, o, mine) {
    if (depthOf(b.pos.x, b.pos.z) > 0.6) return false;
    const dx = o.pos.x - b.pos.x, dz = o.pos.z - b.pos.z, d = Math.hypot(dx, dz);
    if (d > (mine ? 16 : 11)) return false;
    let ex = 0, ez = 0, ok = false;
    for (let r = d - 0.9; r > 0; r -= 0.6) { const x = b.pos.x + dx / d * r, z = b.pos.z + dz / d * r; if (depthOf(x, z) < 0.55) { ex = x; ez = z; ok = d - r < 3.0; break; } }
    if (!ok) return false;
    const a = o.life.act; a.by = b;
    return go(b, { x: ex, z: ez, r: 0.8, run: true, shy: 0.95, till: C.T + 9, fail() { if (a.by === b) a.by = null; }, then() {
      if (o.dead || o.life.act !== a) return;
      start(b, "haul", { who: o }); say(b, of(SAY.haul, b.life.seed), true);
      start(o, "hauled", { by: b, u: 0, hand: vec() }); o.life.act.hand.copy(o.pos); o.life.act.hand.y += 1.2;
    } });
  }
  // ---- somebody crying, and an arm to put round them ----
  const sad = (o) => { const a = o.life && o.life.act; return !!a && !o.dead && !o._svc && a.k === "sit" && a.pose === "head" && !a.arm; };
  function sitBy(b, o) {
    const L = b.life, a = o.life.act, y = o.group.rotation.y, s = (b.pos.x - o.pos.x) * Math.cos(y) - (b.pos.z - o.pos.z) * Math.sin(y) >= 0 ? -1 : 1;
    a.arm = b; a.till = Math.max(a.till, C.T + 12);
    return go(b, { x: o.pos.x - Math.cos(y) * s * 0.55, z: o.pos.z + Math.sin(y) * s * 0.55, r: 0.55, shy: 0.4, till: C.T + 14, fail() { if (a.arm === b) a.arm = null; }, then() {
      if (o.dead || o.life.act !== a) return;
      N.comforted++; start(b, "comfort", { who: o, side: s, till: C.T + 9 + 7 * L.seed });
    } });
  }
  // "Somebody!" (whoever is straining at a slab with one pair of hands: yours, mostly)
  let shoutT = -99; const shoutP = { x: 0, z: 0 };
  function shout(x, z) { shoutT = C.T; shoutP.x = x; shoutP.z = z; }
  function help(b, L, T) {
    if (!C.adv && sads.length && T > (L.sitT || 0) && !b.swim && b.hp > 40) {
      L.sitT = T + 1.1;
      let o = null, bd = L.bond ? 40 : 11;
      for (let i = 0; i < sads.length; i++) { const q = sads[i], mine = L.bond && L.bond.m.indexOf(q) >= 0, d = dist(q.pos, b.pos); if (q !== b && sad(q) && d < (mine ? 40 : 11) && (mine || hmix(L.hid, C.ep * 7 + 31) < 0.30) && d < bd) { bd = d; o = q; } }
      if (o) return sitBy(b, o);
    }
    if (!needs.length || T < (L.helpT || 0) || b.hp < 45 || b.wet || L.limp > 0.4) return false;
    L.helpT = T + 0.7;
    // the nerve for it: his own, and it costs more the worse it is here; and less when somebody is shouting for hands, or was there for him once
    const nerve = 0.25 + 0.5 * S.skillOf(b) + 0.35 * hmix(L.hid, 41) + (T - shoutT < 5 && dist(shoutP, b.pos) < 28 ? 0.35 : 0) + (b._savedBy ? 0.25 : 0), th = threat(b);
    if (nerve < 0.45 + th * 0.6) return false;
    if (C.live && b.state !== "hide" && th > 0.3) return false;
    let best = null, bd = C.live ? 13 : 26;
    for (let i = 0; i < needs.length; i++) { const o = needs[i]; if (o === b || !needsHelp(o)) continue; const d = dist(o.pos, b.pos); if (d < bd && Math.abs((o.pos.y || 0) - (b.pos.y || 0)) < 3.5) { bd = d; best = o; } }
    return best ? offer(b, best, false) : false;
  }
  // on his feet, an arm over the shoulder
  function carry(b, o) {
    const L = b.life, y = b.group.rotation.y, side = (o.pos.x - b.pos.x) * Math.cos(y) - (o.pos.z - b.pos.z) * Math.sin(y) >= 0 ? 1 : -1;
    N.walked++; L.sup = o; L.supT = C.T; L.supSide = side;
    stop(o, true); start(o, "carried", { by: b, side: side });
  }
  // the one doing the carrying: his own plan, half the pace
  function leading(b, L) {
    const o = L.sup, T = C.T, a = o && o.life.act;
    if (!o || o.dead || !a || a.k !== "carried" || b.swim) { L.sup = null; return false; }
    L.pace = 0.52; L.pose = L.supSide > 0 ? "svHoldL" : "svHoldR";
    const K = CBZ.survCamp, K0 = !C.adv && K && K.open && K.open() ? K.center : null;       // the lawn by the church, when nothing is coming
    const there = K0 && Math.hypot(b.pos.x - K0.x, b.pos.z - K0.z) < 5;
    const done = b.state === "hide" || there || !C.live && !K0 && T - L.supT > 9 + 6 * L.seed || T - L.supT > (K0 ? 110 : 45);
    if (done) {
      L.sup = null; L.pose = null;
      if (there) { stop(o, true); if (K.send(o, 1)) return false; }
      start(o, "sit", { pose: b.state === "hide" ? "knees" : "spent", till: T + 14 + 8 * o.life.seed, hide: false, near: b, yaw: o.group.rotation.y });
      return false;
    }
    if (C.adv) return false;                                 // where to is still the brain's
    if (K0) { walkRound(b, K0.x, K0.z, false); return true; }
    if (T > (L.supGo || 0)) { L.supGo = T + 30; L.supX = b.pos.x + Math.sin(b.group.rotation.y) * 9; L.supZ = b.pos.z + Math.cos(b.group.rotation.y) * 9; }
    walkTo(b, L.supX, L.supZ, false); return true;
  }

  // ============================================================
  //  CAUGHT UNDER WHAT CAME DOWN
  // ============================================================
  let chunkGeo = null;
  function chunk() {
    if (chunkGeo) return chunkGeo;
    // a broken piece of floor slab: no straight edge left on it, its bars sticking out
    let g = new THREE.BoxGeometry(1.7, 0.30, 1.15, 5, 1, 4);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = (a) => hmix(Math.round(x * 20) * 131 + Math.round(z * 20) * 17 + Math.round(y * 20), a) - 0.5;
      const edge = Math.max(Math.abs(x) / 0.85, Math.abs(z) / 0.575) > 0.98 ? 1 : 0.25;
      p.setXYZ(i, x + q(1) * 0.24 * edge, y + q(2) * 0.09, z + q(3) * 0.22 * edge);
    }
    g = g.toNonIndexed(); g.computeVertexNormals(); g._shared = true;
    return (chunkGeo = g);
  }
  function footEdge(B, x, z) {
    // the nearest side of it, a step out from the wall line
    const hw = B.w / 2 + 0.55, hd = B.d / 2 + 0.55, dx = x - B.ox, dz = z - B.oz;
    const ex = hw - Math.abs(dx), ez = hd - Math.abs(dz);
    if (ex < ez) return { x: B.ox + (dx < 0 ? -hw : hw), z: clamp(z, B.oz - hd + 1, B.oz + hd - 1), nx: dx < 0 ? -1 : 1, nz: 0 };
    return { x: clamp(x, B.ox - hw + 1, B.ox + hw - 1), z: B.oz + (dz < 0 ? -hd : hd), nx: 0, nz: dz < 0 ? -1 : 1 };
  }
  /* The director's cap has just kept somebody alive who was under a building
     (modes/survival.js killBot): he is at the edge of it with his legs caught. */
  function spared(b, why) {
    const L = b.life, A = CBZ.surv && CBZ.surv.arena; why = String(why || "");
    if (!on() || !L || L.act && L.act.k === "pinned" || b._aboard || traps.length >= 5 || !A) return false;
    if (/boulder/.test(why)) return dry(b.pos.x, b.pos.z) && trap(b, b.pos.x, b.pos.z, b.group.rotation.y, "rock");
    if (/let its snow go/.test(why)) return bury(b);
    if (!/collaps|crushed under|buried when|ground floor gave/.test(why)) return false;
    const B = houseBy(A, b, 3); if (!B) return false;
    const e = footEdge(B, b.pos.x, b.pos.z);
    return dry(e.x, e.z) && trap(b, e.x, e.z, Math.atan2(e.nx, e.nz), "slab");
  }
  function houseBy(A, b, r) {
    let B = null, bd = r;
    for (const f of A.fragile || []) { const ex = Math.max(0, Math.abs(b.pos.x - f.ox) - f.w / 2), ez = Math.max(0, Math.abs(b.pos.z - f.oz) - f.d / 2), d = Math.hypot(ex, ez); if (d < bd) { bd = d; B = f; } }
    return B;
  }
  const dry = (x, z) => S.waterDepth(x, z) <= 0.2 && S.bedAt(x, z) >= CBZ.surv.arena.groundHeightAt(x, z) - 0.5;
  /* UNDER WHAT CAME OFF THE ROOF (systems/blizzard.js, where the slide lands on
     him): face down with it over his legs and back, his arms free, out from the wall. */
  function bury(b, nx, nz) {
    const L = b.life, A = CBZ.surv && CBZ.surv.arena;
    if (!on() || !L || !A || b._aboard || b._svc && b._svc !== "friend" && b._svc !== "aside" || L.act && L.act.k === "pinned" || traps.length >= 5 || !dry(b.pos.x, b.pos.z)) return false;
    if (nx == null) { const B = houseBy(A, b, 4); if (!B) return false; const e = footEdge(B, b.pos.x, b.pos.z); nx = e.nx; nz = e.nz; }
    if (b._svc && CBZ.survCrew) CBZ.survCrew.free(b);
    return trap(b, b.pos.x + nx * 0.25, b.pos.z + nz * 0.25, Math.atan2(nx, nz) + (L.seed - 0.5) * 0.9, "snow");
  }
  let rockGeo = null;
  function rock() {
    if (rockGeo) return rockGeo;
    rockGeo = CBZ.makeRock ? CBZ.makeRock(0.62, 0x2F19, 1, { scrapes: 9, depthMin: 0.08, depthMax: 0.34 }) : new THREE.DodecahedronGeometry(0.62, 0);
    rockGeo._shared = true; return rockGeo;
  }
  const UNDER = { slab: { h: 0.34, hex: 0x8d877c, need: 15 }, rock: { h: 0.40, hex: 0x85796a, need: 17 }, snow: { h: 0, need: 9 } };
  function trap(b, x, z, yaw, kind) {
    const L = b.life; if (!UNDER[kind]) kind = "slab";
    if (CBZ.ragdollDrop && b._ragSlot != null) CBZ.ragdollDrop(b);
    if (CBZ.bodyFall && CBZ.bodyFall.clear) CBZ.bodyFall.clear(b);
    if (b._phys) { b._phys.down = 0; b._phys.air = false; b._phys.kx = b._phys.kz = 0; }
    b.group.rotation.set(0, yaw, 0);
    const sx = x - Math.sin(yaw) * 0.55, sz = z - Math.cos(yaw) * 0.55, y = S.bedAt(x, z); let m = null;
    if (kind === "snow") heap(sx, sz, yaw);
    else {
      m = new THREE.Mesh(kind === "rock" ? rock() : chunk(), CBZ.cmat ? CBZ.cmat(UNDER[kind].hex) : new THREE.MeshLambertMaterial({ color: UNDER[kind].hex }));
      m.castShadow = true; m.receiveShadow = true; m.name = "caught-under-this";
      m.position.set(sx, y + UNDER[kind].h, sz); m.rotation.order = "YXZ"; m.rotation.set(-0.16, yaw + (L.seed - 0.5) * 0.5, 0.10);
      if (b.group.parent) b.group.parent.add(m);
    }
    const t = { b: b, kind: kind, x: x, z: z, yaw: yaw, sx: sx, sz: sz, y: y, work: 0, need: UNDER[kind].need + 9 * L.seed, men: [], mesh: m, done: false, t0: C.T, sayT: C.T + 1.5, puffT: 0, dug: 0 };
    traps.push(t); N.trapped++;
    if (L.act) stop(b, true);
    if (b._inj && AID()) AID().close(b._inj);                     // (whatever else it did to him can wait till he is out)
    b.pos.x = x; b.pos.z = z; b.dead = false; L.limp = 0.85; L.limpSide = L.seed < 0.5 ? -1 : 1; L.wasBusy = false; L.upT = -9;
    start(b, "pinned", { trap: t }); L.apart = true;
    return true;
  }
  // the snow over him, and what the hands take off it: a stroke at a time off one side and then the other
  function heap(x, z, yaw) { const P = CBZ.snowpack; if (!P || !P.stamp) return; P.stamp(x, z, 0.95, 0.62); P.stamp(x - Math.sin(yaw) * 0.5, z - Math.cos(yaw) * 0.5, 0.8, 0.5); }
  function dugOut(t) {
    const P = CBZ.snowpack, n = ++t.dug, u = clamp(t.work / t.need, 0, 1), an = n * 2.4, r = 0.65 * (1 - u); if (!P || !P.stamp) return;
    P.stamp(t.sx + Math.sin(an) * r, t.sz + Math.cos(an) * r, 0.42, -0.02);
    if (P.puff) P.puff(t.sx + Math.sin(an) * 0.5, t.y + 0.35, t.sz + Math.cos(an) * 0.5, 4, 0.25, { vy: 1.5, vr: 1.2, size: 0.12, grow: 0.6, life: 0.9, buoy: -3 });
  }
  function tickTraps(dt) {
    for (let i = traps.length - 1; i >= 0; i--) {
      const t = traps[i], b = t.b, a = b.life && b.life.act;
      if (t.done) {
        // it is heaved up on its edge and goes over behind him
        t.doneT += dt;
        if (!t.mesh) { traps.splice(i, 1); continue; }
        const u = clamp(t.doneT / 0.9, 0, 1), e = u * u * (3 - 2 * u), h = UNDER[t.kind].h;
        t.mesh.rotation.x = -0.16 - 1.9 * e; t.mesh.position.y = t.y + h + Math.sin(u * Math.PI) * (t.kind === "rock" ? 0.12 : 0.45); t.mesh.position.x = t.sx - Math.sin(t.yaw) * 0.95 * e; t.mesh.position.z = t.sz - Math.cos(t.yaw) * 0.95 * e;
        if (u >= 1 && !t.fell) { t.fell = true; t.mesh.position.y = t.y + h * (t.kind === "rock" ? 0.9 : 0.5); t.mesh.rotation.x = -Math.PI - 0.05; if (CBZ.sfxAt) CBZ.sfxAt("collapse", t.sx, t.sz, { volume: 0.25, y: t.y }); }
        if (t.doneT > 90) { drop(t.mesh); traps.splice(i, 1); }
        continue;
      }
      if (b.dead || !a || a.k !== "pinned") { if (t.men.length) for (const m of t.men.slice()) if (m.life && m.life.act && m.life.act.trap === t) stop(m); t.done = true; t.doneT = 0.95; t.fell = true; continue; }
      t.work += dt * 0.10;                                    // what he manages himself
      if (C.T > t.sayT) { t.sayT = C.T + (t.men.length ? 7 : 3.6); say(b, of(SAY.pinned, hmix(b.life.hid, C.seq))); }
      let hands = 0; for (const m of t.men) if (m.life.act && m.life.act.k === "dig") hands++;
      if (hands) {
        if (t.mesh) t.mesh.rotation.z = 0.10 + Math.sin(C.T * 5.4) * 0.018 * hands;
        if (C.T > t.puffT) { t.puffT = C.T + (t.kind === "snow" ? 0.6 : 0.85); if (t.kind === "snow") dugOut(t); if (CBZ.sfxAt && heard(b, 30)) CBZ.sfxAt("land", t.sx, t.sz, { volume: 0.35, y: t.y }); }
      }
      if (t.work >= t.need) {
        t.done = true; t.doneT = 0; N.freed++; if (CBZ.sfxAt) CBZ.sfxAt("thud", t.sx, t.sz, { y: t.y });
        const men = t.men.slice(); for (const m of men) if (m.life && m.life.act && m.life.act.k === "dig") stop(m);
        const L = b.life; b._held = false; L.act = null; b.hp = Math.max(b.hp, 24); L.hp = b.hp;
        // out, with the leg it had him by; out of the snow he is only frozen through
        if (t.kind === "snow") { L.limp = 0.3; b._blzCold = 1; if (CBZ.snowpack && CBZ.snowpack.stamp) CBZ.snowpack.stamp(t.sx, t.sz, 1.0, -0.03); }
        hurtSit(b, { kind: t.kind === "snow" ? "cold" : "leg", why: "crushed", wait: 3 });
        const m = men.find((q) => !q.isMe && up(q) && !q.life.sup && !q._crew), A = AID();
        if (men.indexOf(ME) >= 0) { say(b, of(SAY.thanks, b.life.seed), true); if (A) A.credit(b, CBZ.player); } else if (men[0]) b._savedBy = men[0];
        if (m) m.life.then = function () { if (needsHelp(b)) offer(m, b, true); };
      }
    }
  }
  const drop = (m) => { if (m && m.parent) m.parent.remove(m); };

  // ============================================================
  //  AFTERWARDS
  // ============================================================
  // where the dead man lies: the middle of him and which way his side is
  const _h = vec(), _f = vec(), _lie = { x: 0, z: 0, nx: 1, nz: 0, yaw: 0, y: 0 };
  function lieOf(o) {
    const ch = o.char; let ok = false;
    if (ch && ch.neck && ch.feet && ch.feet.ll) {
      ch.group.updateWorldMatrix(true, true);
      ch.neck.getWorldPosition(_h); ch.feet.ll.getWorldPosition(_f);
      ok = Number.isFinite(_h.x + _f.x) && Math.hypot(_h.x - _f.x, _h.z - _f.z) > 0.3 && Math.hypot(_h.x - o.pos.x, _h.z - o.pos.z) < 4;
    }
    if (!ok) { _h.set(o.pos.x, o.pos.y || 0, o.pos.z + 0.6); _f.set(o.pos.x, o.pos.y || 0, o.pos.z - 0.6); }
    const dx = _h.x - _f.x, dz = _h.z - _f.z, m = Math.hypot(dx, dz) || 1;
    _lie.x = (_h.x + _f.x) / 2; _lie.z = (_h.z + _f.z) / 2; _lie.nx = dz / m; _lie.nz = -dx / m; _lie.yaw = Math.atan2(dx, dz); _lie.y = Math.min(_h.y, _f.y);
    return _lie;
  }
  let sheetGeo = null;
  function sheetShape() {
    if (sheetGeo) return sheetGeo;
    const g = new THREE.PlaneGeometry(1.05, 1.95, 16, 26); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), u = z / 0.975;                       // + = the head
      const tall = u > 0.72 ? 0.24 : u > 0.2 ? 0.27 : u > -0.25 ? 0.22 : u > -0.8 ? 0.15 + 0.03 * Math.sin(u * 9) : 0.25;
      const w = u > 0.72 ? 0.15 : u > 0.1 ? 0.30 : 0.23, body = Math.exp(-Math.pow(Math.abs(x) / w, 3.2));
      const end = clamp((1 - Math.abs(u)) * 9, 0, 1), fold = Math.sin(x * 23 + z * 7) * 0.012 + Math.sin(z * 15 - x * 9) * 0.010;
      p.setXYZ(i, x + Math.sin(z * 8) * 0.03, 0.02 + (tall * body + fold * (0.4 + body)) * end, z + Math.sin(x * 9) * 0.03);
    }
    g.computeVertexNormals(); g._shared = true;
    return (sheetGeo = g);
  }
  const CLOTH = [0xb9b2a2, 0x5d6a78, 0x7b6a55, 0xa9a59a];
  function lay(o, h) {
    if (!o || o._sheet) return o && o._sheet;
    const at = lieOf(o), m = new THREE.Mesh(sheetShape(), CBZ.cmat ? CBZ.cmat(of(CLOTH, h)) : new THREE.MeshLambertMaterial({ color: CLOTH[0] }));
    m.receiveShadow = true; m.name = "laid-over-him"; m.position.set(at.x, S.bedAt(at.x, at.z) + 0.02, at.z); m.rotation.y = at.yaw; m.scale.set(1, 1, 0.12);
    if (o.group.parent) o.group.parent.add(m);
    const s = { m: m, o: o, x: at.x, z: at.z, yaw: at.yaw }; sheets.push(s); o._sheet = s; N.sheets++;
    if (CBZ.sfxAt) CBZ.sfxAt("cloth", at.x, at.z, { y: m.position.y });
    return s;
  }
  function unroll(s, k) { const e = k * k * (3 - 2 * k), z = 0.12 + 0.88 * e, off = (1 - z) * 0.95; s.m.scale.z = z; s.m.position.x = s.x + Math.sin(s.yaw) * off; s.m.position.z = s.z + Math.cos(s.yaw) * off; }

  function after(b, L, T) {
    if (b.plan || b.swim) return false;                                          // (still on his way out)
    if (L.cover && !L.cover._sheet && !L.cover.culled) { const o = L.cover; L.cover = null; return coverHim(b, o, T); }
    if (L.role !== C.ep) {
      L.role = C.ep;
      const r = hmix(L.hid, C.ep * 11 + 19);
      L.pickT = T + 0.4 + 2.4 * L.seed; L.pickR = r;
      return false;
    }
    if (L.pickT && T > L.pickT) {
      L.pickT = 0;
      const r = L.pickR, bad = b.hp < 55 || L.limp > 0.3;
      // the nearest of the dead nobody has seen to
      if (r > 0.45) { let best = null, bd = 16; for (const o of CBZ.bots) if (o.dead && !o.culled && !o._sheet && !o._sheetBy && (o.deadT || 0) > 3) { const d = dist(o.pos, b.pos); if (d < bd && S.waterDepth(o.pos.x, o.pos.z) < 0.1) { bd = d; best = o; } } if (best) return coverHim(b, best, T); }
      if (bad || r < 0.17) { N.sat++; if (bad && b.hp < 46) hurtSit(b, { light: true, wait: 2 }); else start(b, "sit", { pose: "head", sob: r < 0.08, till: T + 9 + 12 * L.seed }); return true; }
      if (r < 0.30) { N.sat++; start(b, "sit", { pose: "spent", till: T + 8 + 9 * L.seed }); return true; }
      if (r < 0.46) { L.dazeT = T + 6 + 10 * L.seed; if (r > 0.40) say(b, of(SAY.after, L.seed)); }
      else if (r < 0.56) { L.stareT = T + 4 + 5 * L.seed; }
      else if (r < 0.70) { N.rang++; if (L.seed < 0.35) start(b, "sit", { pose: "phone", till: T + 7 + 9 * L.seed }); else start(b, "tell", { till: T + 6 + 7 * L.seed }); return true; }
    }
    if (T < (L.stareT || 0)) { stand(b); L.pose = "gasp"; return true; }
    if (T < (L.dazeT || 0)) { L.pace *= 0.42; if (hmix(L.hid, Math.floor(T / 4) + 90) < 0.3) L.pose = "svSearch"; }
    return false;
  }
  function coverHim(b, o, T) {
    const at = lieOf(o), L = b.life, side = (b.pos.x - at.x) * at.nx + (b.pos.z - at.z) * at.nz >= 0 ? 1 : -1;
    o._sheetBy = b;
    return go(b, { x: at.x + at.nx * 0.66 * side, z: at.z + at.nz * 0.66 * side, r: 0.6, shy: 0.4, till: T + 16, fail() { o._sheetBy = null; }, then() { if (o._sheet || o.culled) return; const p = lieOf(o); start(b, "drape", { who: o, ax: p.x, az: p.z }); } });
  }

  // ============================================================
  //  YOUR HANDS. The same acts with you in them: ME stands in for the helper
  //  in everything above (by / sup / men), and systems/survival_interact.js
  //  puts whatever mine() answers on the card or the thumb dock.
  // ============================================================
  const ME = {
    isMe: true, name: "", hp: 100, wet: false, char: null, inventory: null,
    get pos() { return CBZ.player.pos; }, get group() { return CBZ.playerChar.group; }, get speed() { return CBZ.player.speed || 0; }, get dead() { return !!CBZ.player.dead; },
    life: { act: null, sup: null, supSide: 1, go: null, then: null, bond: null, seed: 0.5, fit: 0.6, hid: 0, limp: 0 },
  };
  const VERB = {
    up: [{ id: "helpUp", label: "Help up", fn: () => myHelp(mp.o) }],
    treat: [{ id: "treat", label: "Bandage", fn: () => AID().playerTreat(mp.o) }, { id: "helpUp", label: "Help up", fn: () => myHelp(mp.o) }],
    lying: [{ id: "treat", label: "CPR", fn: () => AID().playerTreat(mp.o) }, { id: "drag", label: "Drag", fn: () => CBZ.verbs && CBZ.verbs.drag(CBZ.surv.playerActor, mp.o, { far: 2.6 }) }],
    lift: [{ id: "lift", label: "Lift", fn: () => myLift(mp.o) }],
    pull: [{ id: "pullOut", label: "Pull out", fn: () => myPull(mp.o) }],
    cover: [{ id: "cover", label: "Cover", fn: () => myCover(mp.o) }],
    go: [{ id: "letGo", label: "Let go", fn: () => myLetGo() }],
    quit: [{ id: "stopLift", label: "Stop", fn: () => stop(ME) }],
  };
  const mp = { o: null, set: null, at: -9 }, _mine = { t: null, set: null };
  // who is in front of you that something can be done for; null = nobody, false = your hands are in the middle of it
  function mine() {
    const L = ME.life, P = CBZ.player;
    if (!on() || !P || P.dead || !CBZ.playerChar) return null;
    if (AID() && AID().busy()) return false;                // (on your knees by somebody: walk off and you have stopped)
    if (L.sup) { _mine.t = L.sup; _mine.set = VERB.go; return _mine; }
    if (L.act) { if (L.act.k !== "dig") return false; _mine.t = L.act.trap.b; _mine.set = VERB.quit; return _mine; }
    const V = CBZ.verbs, pa = CBZ.surv && CBZ.surv.playerActor;
    if (V && V.holding && pa && V.holding(pa)) return null;
    if (C.T - mp.at > 0.15 || C.T < mp.at) { mp.at = C.T; myPick(P.pos); }
    if (!mp.o) return null;
    _mine.t = mp.o; _mine.set = mp.set; return _mine;
  }
  function myPick(p) {
    mp.o = null; mp.set = null;
    if (busy(CBZ.surv.playerActor)) return;
    const yaw = CBZ.cam ? CBZ.cam.yaw : 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw), swim = depthOf(p.x, p.z) > 1.1;
    let best = 1e9;
    const see = (o, x, z, reach, set) => {
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d > reach || Math.abs((o.pos.y || 0) - p.y) > 2.2) return;
      const dot = d > 0.3 ? (dx * fx + dz * fz) / d : 1; if (dot < 0.35) return;
      const w = d * (1.7 - 0.7 * dot); if (w < best) { best = w; mp.o = o; mp.set = set; }
    };
    const word = () => { if (mp.set === VERB.treat || mp.set === VERB.lying) mp.set[0].label = AID().verbFor(mp.o._inj) || mp.set[0].label; };
    if (swim) return;
    for (let i = 0; i < CBZ.bots.length; i++) {
      const o = CBZ.bots[i], dx = o.pos.x - p.x, dz = o.pos.z - p.z; if (dx * dx + dz * dz > 25) continue;
      const a = o.life && o.life.act, I = o._inj; if (o._aboard) continue;
      if (o.dead) { if (!o.culled && !o._sheet && !o._sheetBy && (o.deadT || 0) > 2.5 && depthOf(o.pos.x, o.pos.z) < 0.1) { const at = lieOf(o); see(o, at.x, at.z, 1.9, VERB.cover); } }
      else if (I && I.lying) { if (I.state === "down" && !I.job) { const at = lieOf(o); see(o, at.x, at.z, 2.3, VERB.lying); } }
      else if (!a) continue;
      else if (hurtA(a)) { if (!(I && I.job)) see(o, o.pos.x, o.pos.z, 2.0, I && I.state === "down" ? VERB.treat : VERB.up); }
      else if (a.k === "pinned") see(o, a.trap.sx, a.trap.sz, 2.3, VERB.lift);
      else if (a.k === "cling" && a.water) see(o, o.pos.x, o.pos.z, 3.1, VERB.pull);
    }
    word();
  }
  function myHelp(o) {
    const a = o && o.life && o.life.act; if (!a || a.k !== "sit" || o.dead || ME.life.sup) return;
    const L = ME.life, y = ME.group.rotation.y;
    if (a.by && a.by.life && a.by.life.go) dropGo(a.by.life);
    L.sup = o; L.supT = C.T; L.supFar = 0; L.supSide = (o.pos.x - ME.pos.x) * Math.cos(y) - (o.pos.z - ME.pos.z) * Math.sin(y) >= 0 ? 1 : -1;
    stop(o, true); start(o, "carried", { by: ME, side: L.supSide }); N.yours++;
    say(o, of(SAY.thanks, o.life.seed), true);
  }
  function myLetGo() {
    const L = ME.life, o = L.sup; if (!o) return;
    L.sup = null;
    if (!up(o) || !o.life.act || o.life.act.k !== "carried") return;
    const far = C.T - L.supT > 4, K = CBZ.survCamp, I = o._inj;
    if (far && AID()) AID().credit(o, CBZ.player);
    // nobody has seen to it yet: he goes down again where you have left him
    if (I && I.state === "down") { hurtSit(o, { again: true, wait: 2 }); return; }
    // at the lawn there is a bed for him; under a roof he sits down in it; out in it he goes on by himself, as well as he can
    if (!C.adv && K && K.center && Math.hypot(o.pos.x - K.center.x, o.pos.z - K.center.z) < 13) { stop(o, true); if (K.send(o, 1)) return; }
    if (C.adv && !S.shelterAt(o.pos.x, o.pos.z)) { if (o.life.act) stop(o, true); }
    else start(o, "sit", { pose: C.adv ? "knees" : "spent", till: C.T + 14 + 8 * o.life.seed, yaw: o.group.rotation.y });
  }
  function myLift(o) {
    const a = o && o.life && o.life.act; if (!a || a.k !== "pinned" || a.trap.done) return;
    ME.life.act = { k: "dig", trap: a.trap, t: 0 }; if (a.trap.men.indexOf(ME) < 0) a.trap.men.push(ME); N.yours++;
  }
  // the bar in your hand and something heavy in front of you (modes/surv_kit.js)
  function liftNear() {
    const p = ME.pos; let best = null, bd = 2.3;
    if (!on() || ME.dead || ME.life.act || ME.life.sup) return false;
    for (const t of traps) { const d = t.done || t.kind === "snow" ? 9 : Math.hypot(t.sx - p.x, t.sz - p.z); if (d < bd) { bd = d; best = t; } }
    if (best) myLift(best.b);
    return !!best;
  }
  function myPull(o) {
    const a = o && o.life && o.life.act; if (!a || a.k !== "cling" || !a.water) return;
    if (a.by && a.by.life.go) dropGo(a.by.life);
    ME.life.act = { k: "haul", who: o, t: 0 }; N.yours++;
    start(o, "hauled", { by: ME, u: 0, hand: vec() }); const h = o.life.act.hand; h.copy(o.pos); h.y += 1.2;
  }
  function myCover(o) {
    if (!o || !o.dead || o.culled || o._sheet || o._sheetBy) return;
    o._sheetBy = ME; N.yours++; ME.life.act = { k: "drape", who: o, t: 0, sheet: null };
  }
  function mineOff() {
    const ch = CBZ.playerChar; ME.life.act = ME.life.sup = null; mp.o = mp.set = null; mp.at = -9;
    if (ch && ch._svMine) { ch._svMine = false; if (BP.rows.indexOf(ch.pose) >= 0) ch.pose = null; ch._svLk = 0; clearHands(ch); }
  }
  // your legs: half the pace with somebody on your shoulder, and no run (systems/handverbs.js loadScale)
  const HANDS = { load: () => (on() && ME.life.sup ? 0.5 : 1) };
  function mineTick(dt) {
    const L = ME.life, ch = CBZ.playerChar, H = CBZ.handVerbs;
    if (H && H.games && H.games.survival !== HANDS) H.games.survival = HANDS;
    if (!ch || !CBZ.player) return;
    if ((L.sup || L.act) && (ME.dead || busy(CBZ.surv.playerActor))) { if (L.sup) myLetGo(); if (L.act) { const a = L.act; if (a.k === "drape" && !a.sheet) a.who._sheetBy = null; stop(ME); } }
    let row = null; const p = ME.pos;
    if (L.sup) {
      const o = L.sup, a = o.life && o.life.act;
      if (o.dead || !a || a.k !== "carried" || a.by !== ME) L.sup = null;
      else {
        // you are off without him: his arm comes off your shoulder
        L.supFar = C.T - L.supT > 1.2 && dist(o.pos, p) > 1.25 || depthOf(p.x, p.z) > 1.1 ? L.supFar + dt : 0;
        if (L.supFar > 0.5) myLetGo(); else { hands(ME, L, ch); row = L.supSide > 0 ? "svHoldL" : "svHoldR"; }
      }
    } else if (L.act) {
      const a = L.act; a.t += dt;
      if (a.k === "dig") {
        const t = a.trap;
        if (t.done || Math.hypot(t.sx - p.x, t.sz - p.z) > 2.5) stop(ME);
        else {
          const bar = !!(CBZ.survKit && CBZ.survKit.has && CBZ.survKit.has("crowbar")) && t.kind !== "snow";      // (it does the work of another pair of hands)
          if (a.t > 0.35) t.work += dt * (bar ? 2.8 : 1.3);
          // it hardly moves for one: you shout, and whoever has it in him comes
          if (!bar && a.t > 1.1 && t.men.length < 2 && t.need - t.work > 4 && C.T - shoutT > 8) { shout(t.sx, t.sz); if (CBZ.speech) CBZ.speech.say(CBZ.surv.playerActor, "Somebody! Give me a hand here!", { secs: 2.2 }); }
          row = "svHeave"; both2(ch, t.sx, t.y + 0.36 + Math.sin(C.T * 5.4) * 0.03, t.sz, p, 0.55); }
      } else if (a.k === "haul") {
        const v = a.who.life && a.who.life.act;
        if (!v || v.k !== "hauled" || dist(a.who.pos, p) > 3.4) stop(ME);
        else { a.u = v.u; row = "svHeave"; both2(ch, v.hand.x, v.hand.y, v.hand.z, p, 0); }
      } else if (a.k === "drape") {
        const at = lieOf(a.who), d = Math.hypot(at.x - p.x, at.z - p.z);
        if (d > 2.7 || a.t > 1.9) { if (!a.sheet) a.who._sheetBy = null; else unroll(a.sheet, clamp((a.t - 0.3) / 1.4, 0, 1)); stop(ME); }
        else { if (a.t > 0.3 && !a.sheet) a.sheet = lay(a.who, L.seed); if (a.sheet) unroll(a.sheet, clamp((a.t - 0.3) / 1.4, 0, 1)); row = "svHeave"; both2(ch, at.x, at.y + 0.34, at.z, p, 0.25); }
      }
    }
    // your own body, seen from outside; behind your eyes nothing changes
    if (row && !(CBZ.fps && CBZ.fps.active) && !ch.riding && (!ch.pose || ch._svMine)) { ch.pose = row; ch._svMine = true; ch._svP = 0; }
    else if (ch._svMine) { if (BP.rows.indexOf(ch.pose) >= 0) ch.pose = null; ch._svMine = false; clearHands(ch); }
    if (ch._svMine || ch._svLk > 0.01) BP.finish(ch, dt);
  }
  // both hands on a thing at x y z, on the side of it that is toward p
  function both2(ch, x, y, z, p, r) {
    const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d;
    (ch._svL || (ch._svL = vec())).set(x + nx * r - nz * 0.17, y, z + nz * r + nx * 0.17);
    (ch._svR || (ch._svR = vec())).set(x + nx * r + nz * 0.17, y, z + nz * r - nx * 0.17);
  }

  // ============================================================
  //  EVERY FRAME
  // ============================================================
  /* The mover asks first (survivorbot.js move): true = this body is not
     walking, it is placed and posed here. */
  function own(b, dt, near) {
    const L = b.life, a = L && L.act;
    if (!a) return false;
    const D = ACT[a.k];
    if (b.pause > -90) b.pause -= dt;
    if (!D.wet && depthAt(b) > 0.6) { stop(b, true); return false; }              // the water has come to him
    a.t += dt;
    D.step(b, L, a, dt);
    const c = L.act;
    if (!c) return false;
    if (c !== a) return true;                                                     // (something else began: next frame's)
    b.speed = a.speed || 0;
    if (!ACT[a.k].wet) { b.wet = false; b.pos.y = S.easeFeet(b.pos.y, S.standY(b), dt); }
    const ch = b.char;
    if (near && ch) {
      const d = Math.min(b._poseDt, 0.1);
      if (ch.legHurt) { L.stash = ch.legHurt; ch.legHurt = null; }
      ch._svP = L.seed * 6.283;
      if (D.stands) { BP.release(ch); ch.pose = a.row; if (L.stash && a.k === "carried") { ch.legHurt = L.stash; L.stash = null; } CBZ.animChar(ch, b.speed, d); BP.finish(ch, d); if (a.row === "svTell") phoneUp(b, L, ch); }
      else {
        O.speed = b.speed; O.seed = L.seed; O.t = a.t; O.k = a.kk; O.side = a.k === "comfort" ? a.side : L.limpSide || 1; O.look = 0; O.phase = a.phase || 0; O.rate = 0; O.lift = 0; O.lh = a.lh || null; O.rh = a.rh || null;
        BP(ch, a.pose, d, O);
        if (a.pose === "phone") { phoneUp(b, L, ch); const H = CBZ.human && CBZ.human.phoneHold; if (H) H(ch, "ear", { arm: "r", k: Math.min(1, d * 9) }); }
      }
    }
    return true;
  }
  function pace(b) { const L = b.life; return (L.pace || 1) * (1 - 0.48 * L.limp) * (L.old ? 0.82 : 1) * (0.72 + 0.28 * clamp(L.air / 0.25, 0, 1)); }

  /* Just before the walk is animated: what the arms are doing over it, and
     whose hand is in his. */
  function dress(b) {
    const L = b.life, ch = b.char; if (!ch) return;
    if (L.stash) { ch.legHurt = L.stash; L.stash = null; }
    if (L.limp > 0.12) { const h = ch.legHurt; if (!h || h._sv) { if (!h) ch.legHurt = { side: L.limpSide || 1, sev: L.limp, t: 9999, _sv: 1 }; else { h.sev = L.limp; h.side = L.limpSide || 1; } } }
    else if (ch.legHurt && ch.legHurt._sv) ch.legHurt = null;
    let want = b.swim ? null : L.pose;
    if (want === "svWind") {
      const y = b.group.rotation.y, s = Math.sin(y), c = Math.cos(y);
      ch._svK = L.windK; ch._svWf = L.wx * s + L.wz * c; ch._svWs = L.wx * c - L.wz * s; ch._svP = L.seed * 6.283;
    }
    else if (want === "svStumble") ch._svU = clamp(1 - (L.stumT - C.T) / 0.9, 0, 1);
    else if (want === "shield") want = overHim(b, L, ch);
    if (L.sup) hands(b, L, ch);
    else if ((!want || want === "svWade") && L.bond && L.bond.kind !== "friends" && !b.swim) want = inHand(b, L, ch) || want;
    if (!want && L.old && !b.swim && b.state !== "flee") want = "svOld";
    if (want) { ch.pose = L.posed = want; } else if (L.posed) { if (ch.pose === L.posed) ch.pose = null; L.posed = null; }
    if (want !== "svFilm" && L.phone) phoneAway(b);
    if (want === "svFilm") phoneUp(b, L, ch);
  }
  // his arm over the head of whoever he is with: the far shoulder of them
  function overHim(b, L, ch) {
    const o = L.guard; if (!o || o.dead) return "svDuck";
    const dx = o.pos.x - b.pos.x, dz = o.pos.z - b.pos.z, d = Math.hypot(dx, dz) || 1, y = b.group.rotation.y, s = dx * Math.cos(y) - dz * Math.sin(y);
    if (d > 1.6) return "svDuck";
    (ch[s > 0 ? "_svL" : "_svR"] || (ch[s > 0 ? "_svL" : "_svR"] = vec())).set(o.pos.x + dx / d * 0.10 + Math.sin(y) * 0.14, o.pos.y + 1.22, o.pos.z + dz / d * 0.10 + Math.cos(y) * 0.14);
    return s > 0 ? "svShieldL" : "svShieldR";
  }
  // hand in hand: both hands go to the one point between them
  function inHand(b, L, ch) {
    const B = L.bond, lead = B.lead; let o = null;
    if (lead === b) { for (const q of B.m) if (q !== b && !q.dead && q.life.side === 1) { o = q; break; } } else if (L.side === 1) o = lead;
    if (!o || o.dead || o.life.act || o.swim || o.life.pose && o.life.pose !== "talk" || o.life.sup || busy(o)) return null;
    const dx = o.pos.x - b.pos.x, dz = o.pos.z - b.pos.z, d = Math.hypot(dx, dz);
    if (d > (L.hand ? 1.30 : 1.02) || d < 0.3 || Math.abs(o.pos.y - b.pos.y) > 0.5) { L.hand = false; return null; }
    const y = b.group.rotation.y, side = (dx * Math.cos(y) - dz * Math.sin(y)) / d, y2 = o.group.rotation.y, back = (-dx * Math.cos(y2) + dz * Math.sin(y2)) / d;
    if (Math.abs(side) < 0.35 || Math.abs(back) < 0.35) { L.hand = false; return null; }
    L.hand = true;
    const run = (b.speed || 0) > 3 ? 0.16 : 0, p = side > 0 ? "_svL" : "_svR";
    (ch[p] || (ch[p] = vec())).set((b.pos.x + o.pos.x) / 2, (b.pos.y + o.pos.y) / 2 + (L.old || o.life.old ? 0.92 : 0.80) + run, (b.pos.z + o.pos.z) / 2);
    return side > 0 ? "svHandL" : "svHandR";
  }
  function hands(b, L, ch) {
    const o = L.sup, y = b.group.rotation.y, s = L.supSide, lx = Math.cos(y) * s, lz = -Math.sin(y) * s, fx = Math.sin(y), fz = Math.cos(y);
    const nearH = s > 0 ? "_svL" : "_svR", farH = s > 0 ? "_svR" : "_svL";
    (ch[nearH] || (ch[nearH] = vec())).set(o.pos.x + lx * 0.12 - fx * 0.10, o.pos.y + 1.00, o.pos.z + lz * 0.12 - fz * 0.10);
    (ch[farH] || (ch[farH] = vec())).set(b.pos.x - lx * 0.16 + fx * 0.20, b.pos.y + 1.24, b.pos.z - lz * 0.16 + fz * 0.20);
  }
  // after the walk is animated: the one he keeps looking back for
  function look(b, dt) {
    const o = b.life.glance, ch = b.char; if (!o || !ch || !ch.neck || b.life.pose) return;
    let r = Math.atan2(o.pos.x - b.pos.x, o.pos.z - b.pos.z) - b.group.rotation.y; r = Math.atan2(Math.sin(r), Math.cos(r));
    const beat = Math.sin(C.T * 1.9 + b.life.seed * 6) > 0.1 ? 1 : 0;              // back, and where he is putting his feet
    ch.neck.rotation.y = damp(ch.neck.rotation.y, clamp(r, -1.15, 1.15) * beat, 9, Math.max(dt, 1 / 60));
    ch.body.rotation.y = damp(ch.body.rotation.y, clamp(r, -0.45, 0.45) * beat, 7, Math.max(dt, 1 / 60));
  }

  // ---- the phone ------------------------------------------------------------
  const pool = [];
  function phoneUp(b, L, ch) {
    if (L.phone || !CBZ.human || !CBZ.human.phoneSeat) return;
    const c = CBZ.camera && CBZ.camera.position; if (c && Math.hypot(c.x - b.pos.x, c.z - b.pos.z) > 45) return;
    let p = pool.find((q) => !q.parent);
    if (!p) {
      if (pool.length >= 10) return;
      if (CBZ.phoneBuildProp) { try { p = CBZ.phoneBuildProp(); } catch (e) { p = null; } }
      if (!p) { p = new THREE.Group(); const body = new THREE.Mesh(CBZ.boxGeom(0.105, 0.215, 0.013), CBZ.cmat(0x17181c)), glass = new THREE.Mesh(CBZ.boxGeom(0.095, 0.2, 0.003), CBZ.cmat(0x9fb6c9, { emissive: 0x6f8ba3, ei: 0.7 })); glass.position.z = 0.008; p.add(body, glass); }
      pool.push(p);
    }
    p.visible = true; L.phone = p; CBZ.human.phoneSeat(ch, p, { arm: "r" });
  }
  function phoneAway(b) { const L = b.life, p = L.phone; L.phone = null; if (p && p.parent) p.parent.remove(p); if (b.char && CBZ.human && CBZ.human.phoneHold && CBZ.human.phoneHold.release) CBZ.human.phoneHold.release(b.char, "r"); }

  // ---- struck down, or dead: nothing of what he was doing is left on him -------
  function knocked(b) {
    const L = b.life; if (!L) return;
    if (!L.wasBusy) { L.wasBusy = true; L.knockT = C.T; }
    if (L.go) dropGo(L);
    L.then = null; L.sup = null; L.pose = null;
    if (L.phone) phoneAway(b);
    if (L.act) {
      if (L.act.k === "pinned" && !b.dead) { if (b._phys) { b._phys.down = 0; b._phys.air = false; b._phys.kx = b._phys.kz = 0; } if (CBZ.bodyFall && CBZ.bodyFall.clear) CBZ.bodyFall.clear(b); return; }
      stop(b, true); if (L.act) stop(b, true);
    }
    const ch = b.char;
    if (ch) { ch.pose = null; ch._svLk = 0; clearHands(ch); if (ch._seatSunk) sinking.push(b); }
  }
  function died(b) { const L = b.life; if (!L || L.gone) return; knocked(b); L.gone = true; if (L.stash && b.char) { b.char.legHurt = null; L.stash = null; } }
  // the seat comes back up under him while the fall has the rest
  function tickSinking(dt) {
    for (let i = sinking.length - 1; i >= 0; i--) {
      const ch = sinking[i].char, m = ch && ch.model;
      if (!m || !ch._seatSunk || BP.on(ch)) { sinking.splice(i, 1); continue; }
      m.position.y = damp(m.position.y, 0, 14, dt);
      if (Math.abs(m.position.y) < 0.01) { m.position.y = 0; ch._seatSunk = 0; sinking.splice(i, 1); }
    }
  }

  /* somebody else has him now (systems/surv_crew.js: a crew, the camp, the boat,
     whoever is on his knees by somebody): out of whatever he was in the middle of */
  function giveUp(b) {
    const L = b.life; if (!L) return;
    if (L.go) dropGo(L);
    if (L.act && L.act.k !== "pinned") stop(b, true);
    L.then = L.sup = L.pose = L.face = L.glance = L.way = null; L.pace = 1;
  }
  // he belongs to nobody any more: on the crew tonight, or on a boat past the light
  function untie(b) {
    const L = b.life, B = L && L.bond; if (!B) return;
    L.bond = null; const i = B.m.indexOf(b); if (i >= 0) B.m.splice(i, 1);
    if (B.lead === b) { B.lead = null; leadOf(B); }
    if (B.m.length < 2) { for (const o of B.m) if (o.life) o.life.bond = null; const k = bonds.indexOf(B); if (k >= 0) bonds.splice(k, 1); }
    else if (B.lead) { let s = 1; for (const o of B.m) if (o !== B.lead && o.life) { o.life.side = s; s = -s; } }
  }
  function clean(b) {
    const L = b.life, ch = b.char;
    untie(b);
    if (L && L.phone) phoneAway(b);
    if (ch) {
      if (L && L.act || BP.on(ch)) BP.wipe(ch);
      ch.pose = null; clearHands(ch); ch._svK = ch._svWf = ch._svWs = undefined; if (ch.legHurt && ch.legHurt._sv) ch.legHurt = null; ch._svLk = 0;
      if (ch.model) ch.model.position.y = 0; ch._seatSunk = 0;
    }
    b.life = null; b._held = false; b._qkBrace = false;
  }
  function reset() {
    for (const t of traps) drop(t.mesh); for (const s of sheets) drop(s.m);
    traps.length = sheets.length = needs.length = sads.length = bonds.length = sinking.length = 0; doors = null;
    C.endT = -99; C.calm = false; C.ep = 0; C.adv = null; C.live = false; C.T = 0; C.scanT = 0; C.seq = 0; saidAt = shoutT = -99;
    for (const k in N) N[k] = 0;
    mineOff();
  }

  // ---- once a frame, before the crowd thinks (survivorbot.js @23) ----------------
  function frame(dt) {
    ways = 1;
    C.T = S.simT(); C.seq = Math.floor(C.T * 2);
    const a = S.adv();
    if (C.adv && !a) C.endT = C.T;
    C.adv = a; C.id = a ? a.id : null; C.phase = a ? a.phase : null; C.live = !!a && a.phase !== "brief"; C.ep = S.ep();
    C.calm = !a && C.T - C.endT < CALM && C.T > 5;
    const q = C.id === "quake" && CBZ.quake && CBZ.quake.motionState ? CBZ.quake.motionState() : null; C.shake = q && q.on ? clamp(q.pga01 || 0, 0, 1) : 0;
    const w = CBZ.weatherWind ? CBZ.weatherWind().speed : 0;
    C.wind = C.live && (C.id === "hurricane" || C.id === "tornado" || C.id === "storm") || w > 12;
    C.cold = C.live && C.id === "blizzard";
    const A = CBZ.smokeAir; C.smoke = !!(A && A.list && A.list.length);
    if (traps.length) tickTraps(dt);
    if (sinking.length) tickSinking(dt);
    mineTick(dt);
    if (C.T < C.scanT) return;
    C.scanT = C.T + 0.25;
    needs.length = sads.length = 0;
    const sh = S.shelters(), bots = CBZ.bots;
    if (sh && (!doors || doors.length !== sh.length)) doors = new Uint8Array(sh.length);
    if (doors) doors.fill(0);
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i]; if (b.dead || !b.life) continue;
      if (needsHelp(b)) needs.push(b); else if (sad(b)) sads.push(b);
      const s = doors && C.adv && b.plan && !b.plan.exit && b.plan.s;
      if (s && b.state !== "hide" && Math.abs(b.pos.x - s.out.x) < 3.2 && Math.abs(b.pos.z - s.out.z) < 3.2) doors[s.i]++;
    }
    for (let i = sheets.length - 1; i >= 0; i--) { const s = sheets[i]; if (s.o.culled || Math.hypot(s.o.pos.x - (s.px == null ? (s.px = s.o.pos.x) : s.px), s.o.pos.z - (s.pz == null ? (s.pz = s.o.pos.z) : s.pz)) > 0.7) { drop(s.m); s.o._sheet = null; sheets.splice(i, 1); } }
  }
  CBZ.onUpdate(22.9, function (dt) { if (on() && CBZ.bots.length) frame(dt); else if (CBZ.playerChar && CBZ.playerChar._svMine) mineOff(); });

  CBZ.survLife = {
    begin: begin, think: think, own: own, pace: pace, dress: dress, look: look, knocked: knocked, died: died, clean: clean, reset: reset,
    water: water, spared: spared,
    // whoever this file poses (systems/quake.js asks before it folds him by hand)
    poses: (a) => !!(a && a.life && on()),
    // in the middle of something the ground does not get to walk him out of (systems/quake.js crowdTick)
    occupied: (a) => !!(a && a.life && on() && (a.life.sup || a.life.act && a.life.act.k !== "cover")),
    mine: mine, me: () => ME, hurtSit: hurtSit, isHurt: (b) => hurtA(b.life && b.life.act), giveUp: giveUp, untie: untie, digSpot: digSpot, digAt: digAt, bury: bury, lift: liftNear,
    trap: trap, start: start, stop: stop, tie: tie, carry: carry, lay: lay, unroll: unroll, takeHold: takeHold, state: C, bonds: bonds, traps: traps,
    /* AS NUMBERS: what they have done this match, and what they are doing now */
    audit: function () {
      const now = {}, poses = {}; let hand = 0, bad = 0;
      for (const b of CBZ.bots) { const L = b.life; if (!L || b.dead) continue; if (L.act) now[L.act.k] = (now[L.act.k] || 0) + 1; if (b.char && b.char.pose) poses[b.char.pose] = (poses[b.char.pose] || 0) + 1; if (L.hand) hand++; if (!Number.isFinite(b.pos.x + b.pos.y + b.pos.z)) bad++; }
      return Object.assign({}, N, { now: now, poses: poses, handInHand: hand, needs: needs.length, notANumber: bad, trapsLive: traps.filter((t) => !t.done).length });
    },
  };
})();
