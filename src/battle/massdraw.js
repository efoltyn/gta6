"use strict";
/* src/battle/massdraw.js — NPC War: THE MASS, DRAWN. Every man who is not a
   FULL rig (src/battle/mass.js) is the real CBZ.human drawn by
   entities/crowdgpu.js: GPU-instanced, posed from the baked bone texture,
   its coarse bodies only where a man is a few dozen points tall. Never a
   stand-in body (the owner's no-fake-crowds rule).

   THE SAME MAN AT EVERY DISTANCE
     look     his skin and hair are the heritage roll studio.cast gives the
              rig (role + variant), his uniform is men.js uniformFor(): the
              colours the rig is built with when he is promoted
     gear     the rig's own kit, baked into the crowd once: the soldier's
              kit (entities/combatkit.js: the nation's helmet in its cover
              colour, the plate carrier, knee pads) on every man whose role
              wears it, and the rifle actorweapons.js puts in his hand
              (one baked rifle per side: each army's first issue in its
              country's model, so the far ranks of an M4 army and an AK
              army carry an M4 and an AK; the exact gun shows on the rig)
     pose     the soldier clips (rifleIdle / rifleWalk / rifleRun) by his
              speed, the gait phase carried per man and handed to the rig's
              own phase at promotion (and back at demotion), so the stride
              does not jump
   THREE LAYERS
     near     everyone inside the FULL ring's outer edge plus a margin: re-cut
              every frame, so a promotion or demotion swaps body and instance
              on the same frame
     far      everyone else alive: re-cut on a slower clock (the GPU carries
              each man along his velocity in between, from his own clock)
     dead     the fallen, laid as their fall left them, re-cut when somebody
              has finished falling
   A MAN DRAWN HERE FALLS TOO. Shot, he used to leave the living layer on that
   frame and turn up lying flat when the dead one was next cut, up to a quarter
   of a second later: he blinked out and came back as a corpse. Now he stays in
   the living layers and plays a baked fall (CBZ.crowdGPU.addClip, the same
   keyed collapse every rig falls with: entities/meleeposes.js), the way the
   round was going, and is handed to the dead layer on its last frame.
   Every number that decides what is drawn (LOD bands, caps, draw distance,
   the far re-cut rate) is the settings panel's (src/battle/settingspanel.js).
   Every src/battle file shares ONE script scope (see ARCHITECTURE.md). */

CBZ.massDraw = (function () {
  const D = {
    on: false, near: null, far: null, dead: null,
    look: null, gear: null, ph: null, nearR: 110, farEvery: 6, farN: 0, deadDirty: true, deadT: 0,
    drawDist: 2400, camAt: { x: 0, z: 0 }, ms: 0, counts: { near: 0, far: 0, dead: 0 },
  };
  const TAU = Math.PI * 2;
  let CL = null;        // clip records
  /* THE FALLS, baked. Each frame is the rig's own fall (meleePoses.startFall,
     then react) from the posture he was in. `t` runs 0..1 in order. */
  const FALLS = [
    { id: "fallBack", variant: "back", stance: "stand", dur: 1.0 },
    { id: "fallFace", variant: "face", stance: "stand", dur: 1.05 },
    { id: "fallKneel", variant: "face", stance: "crouch", dur: 0.8 },
  ];
  D.addFalls = function () {
    const G = CBZ.crowdGPU, M = CBZ.meleePoses;
    if (!G || !G.addClip || !M || !M.startFall || !M.react || !CBZ.animChar) return false;
    let ok = true;
    FALLS.forEach(function (F) {
      const N = 18;
      const good = G.addClip({ id: F.id, n: N, period: F.dur, once: true, imp: 4, impOf: "down", pose: function (ch, t) {
        if (t <= 0) {
          ch.fall = null; ch.soldier = { carry: "low", stance: F.stance, cover: null, arms: F.stance === "crouch" };
          for (let i = 0; i < 40; i++) CBZ.animChar(ch, 0, 1 / 30);      // into the posture he is shot in
          M.startFall(ch, { variant: F.variant, side: 1, ko: true, hold: true, seed: 2.1 });
          CBZ.animChar(ch, 0, 1e-4);
          return;
        }
        /* (the whole animator, not the fall's own layer alone: it is what takes
           last frame's root offset back out before the fall writes this one's.
           Stepping the layer by itself sank him a little more every frame, and
           he ended a metre under the ground) */
        ch.soldier.stance = "stand"; ch.soldier.arms = false;             // (his knees are not holding him any more: the crouch's own drop lets go)
        const h = M.fallTimes(F.variant, "", 1).fall * 1.02 / (N - 1) / 3;
        for (let i = 0; i < 3; i++) CBZ.animChar(ch, 0, h);
        ch.group.position.y = F.variant === "back" ? 0.035 * Math.sin(Math.PI * t) : 0;       // (half way over backward his heels and seat went through the ground)
        if (t >= 1) { ch.fall = null; ch.soldier = null; ch.group.position.y = 0; }
      } });
      ok = ok && good !== false;
    });
    return ok;
  };
  /* WHAT THEY DO BESIDES FIGHT, baked the same way: the acts of core/human.js that change a
     man's outline, held by the same code that holds them on the rigs (acting.js still). A man
     with his hands up was drawn lying down, and one on another's shoulders was under his feet. */
  const ACTC = [["warHands", "hands", 4, 4], ["warKneel", "kneel", 4, 4], ["warMarch", "march", 16, 1.1], ["warCaptive", "captive", 4, 5], ["warSit", "sit", 6, 5], ["warHang", "hang", 4, 1.4]];
  D.addActs = function () {
    const G = CBZ.crowdGPU, W = CBZ.warActing;
    if (!G || !G.addClip || !W || !W.still) return false;
    let ok = true;
    ACTC.forEach(function (A) { ok = G.addClip({ id: A[0], n: A[2], period: A[3], pose: function (ch, t) { W.still(ch, A[1], t); } }) !== false && ok; });
    return ok;
  };
  /* THE KIT ON THE BAKE RIG. Registered before the first bake (the crowd
     bakes when the first layer is built, in begin()). */
  function gearOn(ch) {
    if (!CBZ.human || !CBZ.human.regions) return;
    // (an ancient army's iron and wool: src/battle/legion.js; first, it is measured on the bare body)
    const LG = CBZ.warLegion, old = LG && (LG.of("red") || LG.of("blue"));
    if (old) LG.bakeKit(ch, old);
    const modern = !old ? "red" : !LG.of("red") ? "red" : !LG.of("blue") ? "blue" : null;
    /* THE KIT: the rig's own (entities/combatkit.js), a rifleman's, worn by
       the bake rig. The helmet (entities/headwear.js's lid on the neck) is
       gear class 1 in the per-instance helmet colour; the carrier, pouches,
       knee pads and ID tape are class 4 (shown on a man whose code says kit),
       in their own baked colours. */
    if (CBZ.combatKit && ch.neck && modern) {
      const before = new Set();
      ch.group.traverse(function (o) { if (o.isMesh) before.add(o); });
      let K = null;
      try { K = CBZ.combatKit.wear(ch, { loadout: "rifleman", nation: nationOf(modern) }); } catch (e) { K = null; }
      if (K) ch.group.traverse(function (o) {
        if (!o.isMesh || before.has(o)) return;
        if (o.userData.combatKit) { o.userData.cgGear = 4; return; }
        let onNeck = false;
        for (let p = o.parent; p; p = p.parent) if (p === ch.neck) { onNeck = true; break; }
        if (onNeck && o.name !== "eyewear") { o.userData.cgGear = 1; o.userData.cgSlot = 8; }
      });
    }
    // the rifles: actorweapons' own props, seated by their own grip solve.
    // Side A's is gear class 2; side B's, when it is another gun, class 5.
    if (CBZ.syncActorWeapon && ch.sockets) {
      const hang = function (r, cls) {
        if (!r) return;
        if (r.legion) { LG.bakeHeld(ch, cls, r.look); return; }
        const a = { char: ch, group: ch.group, armed: true, weapon: r.name, weaponLook: r.look, isPlayer: false, dead: false, pos: ch.group.position };
        let prop = null;
        try { prop = CBZ.syncActorWeapon(a); } catch (e) { prop = null; }
        if (prop) prop.traverse(function (o) { if (o.isMesh) o.userData.cgGear = cls; });
      };
      hang(D.rifleA || { name: "AK-47", look: null }, 2);
      if (D.rifleB) hang(D.rifleB, 5);
    }
  }
  /* the per-row arrays follow the store's capacity */
  D.grow = function () {
    const n = STORE.cap;
    if (D.look.length >= n) return;
    const g = function (A, T) { const b = new T(n); b.set(A); return b; };
    D.look = g(D.look, Int32Array); D.gear = g(D.gear, Float32Array); D.ph = g(D.ph, Float32Array); D.clipOf = g(D.clipOf, Uint8Array);
    D.inDead = g(D.inDead, Uint8Array); D.fellAs = g(D.fellAs, Uint8Array); D.phT = g(D.phT, Float32Array); D.fallT = g(D.fallT, Float32Array);
  };
  /* WHO ROW r LOOKS LIKE: the same man the rig is when he is promoted */
  function lookRow(r) {
    const G = CBZ.crowdGPU, C = STORE.cols, cache = D.cache;
    if (C.kind[r] !== 0) { D.look[r] = -1; return; }
    const team = C.side[r] ? "blue" : "red", i = C.spawnI[r];
    const tr = trainingOf(trainAt(team, i));
    const u = MASS.unitOf[C.unit[r]] || {};
    // his kit: the role he would have on the rig (combatkit.js), and his
    // army's camouflage as the cloth's mean colour
    const K = CBZ.combatKit, nat = nationOf(team), LG = CBZ.warLegion && CBZ.warLegion.of(team);
    const role = K && !LG ? K.roleFor({ tier: tr.id, wid: u.wid, i: i, nation: nat }) : null;
    const kitted = !!(K && role && K.LOADOUTS[role] && K.LOADOUTS[role].carrier === "plates");
    let U = uniformFor(team, tr.id, i);
    if (K && role && role !== "civilian" && role !== "militia") {
      const cl = K.crowdLook({ loadout: role, nation: nat });
      const lf = (CBZ.npcwar && CBZ.npcwar.camoLift) || 1;          // (the same cloth the rigs wear: men.js liftCamo)
      // (the camouflage tile is drawn as it is written: its mean must not be decoded either, or the army is black from forty metres. 0.8: folds and pouches)
      U = { torso: shade(cl.shirt, lf * 0.8), arms: shade(cl.sleeve, lf * 0.8), legs: shade(cl.pants, lf * 0.8), shoes: K.lin(cl.shoes) };
    }
    let skin = 0xc9a07a, hair = 0x2a1f18, cut = null, her = null;
    const v = i * 2 + (team === "red" ? 0 : 1);
    if (CBZ.heritageRoll) { try { const h = CBZ.heritageRoll(null, "cast|" + tr.role + "|" + v); if (h) { skin = h.skin; hair = h.hair; cut = h.hairStyle; her = h.heritage; } } catch (e) {} }
    const key = skin + "|" + hair + "|" + cut + "|" + her + "|" + U.torso + "|" + U.legs + "|" + U.arms + "|" + U.shoes;
    let lk = cache.get(key);
    if (lk == null) {
      lk = G.look({ build: "m", skin: skin, hair: hair, hairStyle: cut, heritage: her, shirt: U.torso, sleeve: U.shortSleeve ? skin : U.arms != null ? U.arms : U.torso,
        pants: U.legs != null ? U.legs : 0x3a4152, shoes: U.shoes != null ? U.shoes : 0x2a2622 });
      cache.set(key, lk);
    }
    D.look[r] = lk;
    const N = K && kitted ? (role === "swat" ? K.SWAT : K.nation(nat)) : null;
    D.gear[r] = LG ? G.gearCode({ hatKind: CBZ.warLegion.gear, rifle: u.wid === "gladius", rifle2: !!D.rifleB && team === "blue" }) : G.gearCode({ helmet: N && N.helmetHex != null ? K.lin(N.helmetHex) : null, rifle: u.wid && u.wid !== "fists", kit: kitted,
      rifle2: !!D.rifleB && team === "blue" });
    D.ph[r] = (r * 0.618) % 1;
  }
  /* rows a host added after begin (MASS.addRows): their looks */
  D.added = function (rows) {
    if (!D.on) return;
    D.grow();
    for (let k = 0; k < rows.length; k++) { const r = rows[k]; lookRow(r); D.inDead[r] = 0; D.fellAs[r] = 0; D.fallT[r] = 0; }
  };
  D.begin = function () {
    D.on = false;
    const G = CBZ.crowdGPU;
    if (!G || typeof document === "undefined") return false;
    // each side's first issued gun, in its country's model, is the one its
    // crowd carries; side B bakes its own only when it differs from A's
    const rifleOf = function (team) {
      const w = CBZ.warLegion && CBZ.warLegion.of(team) ? gunChoiceAt(team, 0) : pickGun(team === "red" ? SET.redW : SET.blueW, 0);
      if (w === "gladius") return CBZ.warLegion && MASS.on ? { name: w, look: team, legion: true } : null;
      if (!GUN_NAME[w] || w === "fists") return null;
      return { name: GUN_NAME[w], look: lookOf(team, w) };
    };
    D.rifleA = rifleOf("red") || { name: "AK-47", look: null };
    const rb = rifleOf("blue");
    D.rifleB = rb && (rb.name !== D.rifleA.name || rb.look !== D.rifleA.look) ? rb : null;
    D.hasFalls = D.addFalls();                    // (before the first bake; false on a crowd that cannot take a clip)
    D.hasActs = D.addActs();
    const LG = D.rifleA.legion || rb && rb.legion ? CBZ.warLegion : null;
    if (LG) LG.CLIPS.forEach(function (q) { G.addClip({ id: q[0], n: q[1], period: q[2], pose: function (ch, t) { CBZ.warActing.still(ch, q[0], t); } }); });
    G.gear(gearOn);
    if (!G.ok()) { D.why = G.audit().why; return false; }
    CL = {
      idle: G.clip("rifleIdle"), walk: G.clip("rifleWalk"), run: G.clip("rifleRun"),
      crouch: G.clip("crouchRun"), down: G.clip("down"),
      fallBack: D.hasFalls ? G.clip("fallBack") : null, fallFace: D.hasFalls ? G.clip("fallFace") : null, fallKneel: D.hasFalls ? G.clip("fallKneel") : null,
      crawl: G.clip("proneCrawl"), prone: G.clip("rifleProne") || G.clip("proneCrawl"), kneel: G.clip("rifleKneel") || G.clip("rifleIdle"),
    };
    CL.act = null;
    if (D.hasActs) {
      const w = G.clip("walk"), A = CL.act = { hands: G.clip("warHands"), kneel: G.clip("warKneel"), march: G.clip("warMarch"), captive: G.clip("warCaptive"), sit: G.clip("warSit"), hang: G.clip("warHang"), limp: G.clip("limp") };
      if (w && A.march) { A.march.speed = w.speed; A.march.radPerM = w.radPerM; }        // (a stride is as long as anybody's)
    }
    CL.leg = null;
    if (LG && G.clip("legFight")) {
      const w = G.clip("walk"), run = G.clip("run"), L = CL.leg = { run: run }; LG.CLIPS.forEach(function (q) { L[q[0]] = G.clip(q[0]); });
      [[L.legMarch, w], [L.legRoofWalk, w], [L.legSide, w], [L.legSideR, w], [L.legCharge, run]].forEach(function (q) { if (q[0] && q[1]) { q[0].speed = q[1].speed; q[0].radPerM = q[1].radPerM; } });
    }
    D.look = new Int32Array(0); D.gear = new Float32Array(0); D.ph = new Float32Array(0); D.phT = new Float32Array(0); D.clk = 0; D.clipOf = new Uint8Array(0);
    D.inDead = new Uint8Array(0); D.fellAs = new Uint8Array(0); D.fallT = new Float32Array(0); D.falling = [];
    D.cache = new Map();
    D.grow();
    for (let r = 0; r < STORE.rows; r++) lookRow(r);
    // a host that adds rows as it goes (MASS.open) says how many to make room for
    const cap = Math.max(1024, STORE.rows, D.capHint || 0);
    D.near = G.layer({ name: "npcwar-near", cap: 8192 });
    D.far = G.layer({ name: "npcwar-far", cap: cap });
    D.dead = G.layer({ name: "npcwar-dead", cap: cap });
    D.applySettings();
    D.on = true;
    return true;
  };
  D.applySettings = function () {
    const S = (typeof SETTINGS !== "undefined" && SETTINGS.cur) || null;
    if (S) { D.drawDist = S.draw; D.farEvery = S.farEvery || 6; }
    if (D.far) D.far.maxDraw = D.drawDist;
    if (D.dead) D.dead.maxDraw = Math.min(D.drawDist, 1200);
    if (D.near) D.near.maxDraw = D.drawDist;
    const fr = (MASS.opt.fullr || CBZ.battleLod.RULES.FULL_R) * CBZ.battleLod.RULES.HYSTERESIS;
    const T = CBZ.crowdGPU ? CBZ.crowdGPU.tier() : { d2: 78 };
    D.nearR = Math.max(fr, T.d2) + 14;
  };
  /* HE IS SHOT DOWN (mass.js, on the core's kill and down events), drawn by
     the crowd: which way he goes over is the round's direction in his own
     frame, from the posture he was in. A man already flat just lies there. */
  D.fell = function (r, dead) {
    if (!D.on || !CL || D.look[r] < 0) return;
    const C = STORE.cols;
    if (C.tier[r] === 0) return;                          // (a rig: it has its own fall)
    if (D.fellAs[r]) { if (dead) D.deadDirty = true; return; }      // he was down already
    // (the posture he was in: killed outright, the core still has it; wounded, it has laid him down already)
    const c0 = D.clipOf[r], pw = C.down[r] ? (c0 === CL.prone.index || c0 === CL.crawl.index ? 2 : c0 === CL.kneel.index || c0 === CL.crouch.index ? 1 : 0) : C.postT[r] > 0 ? Math.min(C.post[r], C.postTo[r]) : C.post[r];
    const flat = pw === 2;
    if (!CL.fallBack || flat) { D.fellAs[r] = flat ? 255 : 0; if (dead) D.deadDirty = true; return; }
    const along = Math.cos(C.hda[r] - C.heading[r]);        // 1: hit from behind, -1: from the front
    const run = C.spd ? C.spd[r] > 2 : false;
    const k = pw === 1 ? CL.fallKneel : ((along > 0 || run || !dead) !== ((r * 0.7549) % 1 < 0.28)) ? CL.fallFace : CL.fallBack;      // (three in ten go over the other way: they turned, they were mid-step)
    D.fellAs[r] = k.index; D.fallT[r] = 0;
    D.falling.push(r);
  };
  // did he go over onto his back? (mass.js, giving a dead man a rig)
  D.fellBack = function (r) { return !!(CL && CL.fallBack && D.fellAs[r] === CL.fallBack.index); };
  const FALL_LEN = {};
  function fallLen(ix) { return FALL_LEN[ix] || (FALL_LEN[ix] = (CBZ.crowdGPU.clip(ix) || {}).period || 1); }
  // the fall he is in, or lies at the end of: the phase to hold
  function fallPhase(r) { const L = fallLen(D.fellAs[r]); return Math.min(0.999, D.fallT[r] / L); }
  /* what he is doing, when it is something his posture does not say (core/human.js); null when it does */
  function actClip(r, spd, C) {
    const A = CL.act; if (!A || !C.act) return null;
    const a = C.act[r], W = CBZ.warActing.ACT;
    if (C.down[r] === 2) return a === W.seated ? A.captive : a === W.kneel ? A.kneel : spd > 0.25 ? A.march : A.hands;
    if (!a) return null;
    if (a === W.carried) return A.hang;
    if (a === W.walk) return spd > 0.15 ? A.limp : CL.idle;
    return a === W.rest || a === W.drink || a === W.stare || a === W.prop || a === W.tq ? A.sit : null;
  }
  // which clip and how fast: his posture (the core's: standing, kneeling,
  // flat), and how he is moving in it (a walk, a run, a rush, a crawl)
  const FELL = {};
  // a man of the line of battle, by what the core has him doing (core/infantry.js STC)
  function legClip(r, spd, C) {
    const L = CL.leg, S = MASS.I.STC, s = C.stc[r];
    if (C.life[r] === 2) return L.run;
    if (s === S.fight) return L.legFight; if (s === S.throw) return L.legThrow; if (s === S.charge) return spd > 0.6 ? L.legCharge : L.legFight;
    if (s === S.roof) return spd > 0.2 ? L.legRoofWalk : L.legRoof; if (s === S.side) return C.bsx[r] < 0 ? L.legSideR : L.legSide;
    return s === S.wall && spd < 0.7 ? L.legWall : spd > 0.2 ? L.legMarch : L.legStand;
  }
  function clipFor(r, spd, C) {
    const act = actClip(r, spd, C); if (act) return act;
    if (CL.leg && C.anc[r] && !C.down[r] && C.life[r] !== 4) return legClip(r, spd, C);
    if (C.life[r] === 1 && C.down && C.down[r] && spd <= 0.12 && CL.fallBack && D.fellAs[r] && D.fellAs[r] !== 255) return FELL[D.fellAs[r]] || (FELL[D.fellAs[r]] = CBZ.crowdGPU.clip(D.fellAs[r]));
    const p = C.down && C.down[r] ? 2 : C.post ? (C.postT[r] > 0 ? C.postTo[r] : C.post[r]) : 0;
    if (p === 2) return spd > 0.3 ? CL.crawl : CL.prone;
    if (C.life[r] === 2 || spd > 3.0) return CL.run;
    if (p === 1) return spd > 0.35 ? CL.crouch : CL.kneel;
    if (spd > 0.35) return CL.walk;
    return CL.idle;
  }
  /* `near`: he stands on the ground as it is DRAWN (HOST.groundAt), like the
     rigs. The core's own height is a 1.5 m grid's, up to a hand off it on a
     dune's face: feet in the sand, or a man floating over his shadow, and a
     jump in height when he became a rig. */
  function leaving(r, C) { if (!MASS.leave.size || !MASS.leave.has(C.squad[r])) return false; const m = STORE.ref[r]; return !!m && MASS.mayLeave(m); }
  function addRow(L, r, C, age, near, how) {
    const vx = C.vx[r], vz = C.vz[r], spd = Math.sqrt(vx * vx + vz * vz);
    const act = C.life[r] === 1 ? actClip(r, spd, C) : null, fell = !act && (C.life[r] === 4 || (C.down[r] && spd <= 0.12));
    if (D.fellAs[r] && !C.down[r] && C.life[r] !== 4) D.fellAs[r] = 0;       // (patched up and back in it: the next time he goes down he falls again)
    if (fell && D.fellAs[r] && D.fellAs[r] !== 255) {
      L.add(C.x[r], near ? HOST.groundAt(C.x[r], C.z[r]) : C.y[r], C.z[r], C.heading[r], D.look[r], D.fellAs[r], fallPhase(r), 0, 1, 0, 0, D.gear[r] & ~10, 0, r, how);
      return;
    }
    const c = clipFor(r, spd, C);
    const rate = c.speed > 0 ? spd * c.radPerM / TAU : (c.period ? 1 / c.period : 0.25);
    /* HIS STRIDE IS ONE, whoever draws him. It was moved on by each layer that asked (twice a frame in the band both draw),
       and the card moved it on again by its own clock: his legs ran at two and three times his pace, and the picture that
       took over from another stood in another step. Now it goes by the time since it was last asked for, and the card is
       told where it stands now. */
    let el = D.clk - D.phT[r]; if (!(el > 0 && el < 0.6)) el = 0;
    let ph = D.ph[r] + rate * el;
    ph -= Math.floor(ph);
    D.ph[r] = ph; D.phT[r] = D.clk;
    D.clipOf[r] = c.index;
    const a = age > 0.6 ? 0.6 : age;
    const px = C.x[r] + vx * a, pz = C.z[r] + vz * a;
    const y = near && !(C.vlt && C.vlt[r] > 0) ? HOST.groundAt(px, pz) : C.y[r];
    // (a prisoner has no rifle, nor a man on somebody's back; a man sat down has put his beside him)
    L.add(px, y, pz, C.heading[r], D.look[r], c.index, ph - CBZ.crowdGPU.now() * rate, rate, 1, vx, vz, act || C.down[r] || C.life[r] === 2 && C.anc && C.anc[r] ? D.gear[r] & ~10 : D.gear[r], 0, r, how);
  }
  D.frame = function (dt) {
    if (!D.on) return;
    const t0 = performance.now();
    D.clk += Math.max(0, Math.min(0.5, dt || 0));
    const C = STORE.cols, cp = CBZ.camera.position, n = STORE.rows;
    const nr2 = D.nearR * D.nearR, inner = Math.max(0, D.nearR - 14), in2 = inner * inner;
    // (the core steps every 0.1 s: a man is carried along his velocity since)
    const age0 = Math.max(0, simT - (MASS.lastStepT || simT));
    // the falls run on the battle's clock
    const fdt0 = D.simWas != null ? Math.max(0, Math.min(0.5, simT - D.simWas)) : 0;
    D.simWas = simT;
    for (let k = D.falling.length - 1; k >= 0; k--) {
      const r = D.falling[k];
      D.fallT[r] += fdt0;
      if (D.fallT[r] >= fallLen(D.fellAs[r])) { D.falling[k] = D.falling[D.falling.length - 1]; D.falling.pop(); if (C.life[r] === 4) D.deadDirty = true; }
    }
    // NEAR: every frame
    D.near.begin();
    let cn = 0;
    for (let r = 0; r < n; r++) {
      if (D.look[r] < 0) continue;
      const l = C.life[r];
      // (he has just got his own body: what was drawn of him here thins out over it, entities/crowdgpu.js NOBODY CHANGES FORM AT ONCE)
      // (his body is about to be let go, mass.js massSchedule: he comes in here over it first)
      if (C.tier[r] === 0) { if (l === 1 || l === 2) { if (leaving(r, C)) addRow(D.near, r, C, age0, true, 3); else if (D.near.going(r)) addRow(D.near, r, C, age0, true, 2); } continue; }
      if (l !== 1 && l !== 2 && !(l === 4 && !D.inDead[r])) continue;       // (the dead not yet in the dead layer: falling, or just down)
      const dx = C.x[r] - cp.x, dz = C.z[r] - cp.z, d2 = dx * dx + dz * dz;
      if (d2 > nr2) continue;
      if (l === 4 && !D.fellAs[r]) { D.near.add(C.x[r], HOST.groundAt(C.x[r], C.z[r]), C.z[r], C.heading[r], D.look[r], CL.down.index, 0, 0, 1, 0, 0, D.gear[r] & ~10, 0, r); continue; }
      addRow(D.near, r, C, age0, true);
      cn++;
    }
    D.near.commit();
    // FAR: on its own clock (and at once when the lens has jumped)
    D.farN++;
    const moved = Math.hypot(cp.x - D.camAt.x, cp.z - D.camAt.z);
    if (D.farN >= D.farEvery || moved > 8) {
      D.farN = 0; D.camAt.x = cp.x; D.camAt.z = cp.z;
      D.far.begin();
      let cf = 0;
      for (let r = 0; r < n; r++) {
        if (C.tier[r] === 0 || D.look[r] < 0) continue;
        const l = C.life[r];
        if (l !== 1 && l !== 2 && !(l === 4 && !D.inDead[r] && D.fellAs[r])) continue;
        const dx = C.x[r] - cp.x, dz = C.z[r] - cp.z, d2 = dx * dx + dz * dz;
        // the band [inner, nearR] is in both: the same body from both, never a gap
        if (d2 < in2) continue;
        addRow(D.far, r, C, age0, d2 < 220 * 220);
        cf++;
      }
      D.far.commit();
      D.counts.far = cf;
    }
    // THE DEAD: when somebody fell, at most four times a second
    D.deadT -= dt; if (ST) ST.U.value += dt;
    if (D.deadDirty && D.deadT <= 0) {
      D.deadDirty = false; D.deadT = 0.25;
      D.dead.begin(); stains(Math.min(20000, D.look.length)); if (ST) ST.n = 0;
      let cd = 0;
      for (let r = 0; r < n; r++) {
        if (C.life[r] !== 4 || D.look[r] < 0) continue;
        const own = C.tier[r] === 0; if (own && !D.dead.going(r)) continue;       // (he has his body now: what was drawn of him thins out over it)
        const fk = D.fellAs[r], flat = fk === 255;
        if (fk && !flat && D.fallT[r] < fallLen(fk)) continue;            // still going down: the living layers have him
        D.inDead[r] = 1; if (!own) stainAt(r, fk);
        D.dead.add(C.x[r], HOST.groundAt(C.x[r], C.z[r]), C.z[r], C.heading[r], D.look[r], flat ? CL.prone.index : fk || CL.down.index, fk && !flat ? 0.999 : 0, 0, 1, 0, 0, D.gear[r] & ~10, 0, r, own ? 2 : 0);
        cd++;
      }
      D.dead.commit(); if (ST) { ST.mesh.count = ST.n; ST.mesh.instanceMatrix.needsUpdate = true; ST.at.needsUpdate = true; }
      D.counts.dead = cd;
    }
    D.counts.near = cn;
    D.ms = performance.now() - t0;
  };
  /* WHAT RAN OUT OF THEM. The far dead lay on clean ground: a field of a hundred
     men shot, and no blood on it until the lens came near. One draw for them all:
     a stain a man, under the chest, spread over his first half minute (in the
     shader, from the hour he fell), laid on the slope he lies on. A man with a
     body of his own has his own blood (systems/gore.js). */
  let ST = null, _sm, _sx, _sy, _sz;
  function stains(cap) {
    if (ST || Q.get("blood") === "0") return ST;
    const V = THREE.Vector3; _sm = new THREE.Matrix4(); _sx = new V(); _sy = new V(); _sz = new V();
    const c = document.createElement("canvas"), n = c.width = c.height = 128, g = c.getContext("2d"), im = g.createImageData(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n * 2 - 1, v = (y + 0.5) / n * 2 - 1, a = Math.atan2(v, u), d = Math.hypot(u, v);
      const e = 0.62 + 0.10 * Math.sin(a * 3 + 1.1) + 0.07 * Math.sin(a * 5 + 4) + 0.045 * Math.sin(a * 11 + 2) + 0.03 * Math.sin(a * 19), k = Math.max(0, Math.min(1, (e - d) / 0.05)), i = (y * n + x) * 4;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = 255 * (0.72 + 0.28 * Math.min(1, (e - d) / 0.25)); im.data[i + 3] = 255 * k * (0.86 + 0.14 * Math.min(1, d / 0.4));
    }
    g.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(c), geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), at = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1), U = { value: 0 };
    t.anisotropy = 4; geo.setAttribute("born", at);
    const m = new THREE.MeshLambertMaterial({ map: t, color: 0x260404, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    m.onBeforeCompile = function (sh) { sh.uniforms.uNow = U; sh.vertexShader = "attribute float born;\nuniform float uNow;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n  transformed.xz *= 0.2 + 0.8 * ( 1.0 - exp( - max( 0.0, uNow - born ) / 9.0 ) );"); };
    m.customProgramCacheKey = function () { return "npcwar-stain"; };
    const mesh = new THREE.InstancedMesh(geo, m, cap); mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.receiveShadow = true; mesh.name = "npcwar-stains"; mesh.count = 0; CBZ.scene.add(mesh);
    return (ST = { mesh: mesh, at: at, U: U, born: new Float32Array(cap), cap: cap, n: 0 });
  }
  function stainAt(r, fk) {
    if (!ST || r >= ST.cap || ST.n >= ST.cap) return;
    const C = STORE.cols, h = C.heading[r], d = CL.fallBack && fk === CL.fallBack.index ? -0.55 : 0.5, q = (r * 0.61803) % 1, x = C.x[r] + Math.sin(h) * d + (q - 0.5) * 0.4, z = C.z[r] + Math.cos(h) * d + ((q * 7) % 1 - 0.5) * 0.4, s = 0.9 + 1.0 * ((q * 13) % 1), a = q * 40, G = HOST.groundAt, y = G(x, z);
    if (!ST.born[r]) ST.born[r] = Math.max(0.01, ST.U.value);
    _sx.set(Math.cos(a), 0, Math.sin(a)); _sz.set(-Math.sin(a), 0, Math.cos(a)); _sx.y = (G(x + _sx.x * 0.4, z + _sx.z * 0.4) - y) / 0.4; _sz.y = (G(x + _sz.x * 0.4, z + _sz.z * 0.4) - y) / 0.4; _sy.crossVectors(_sz, _sx).normalize();
    _sm.makeBasis(_sx.multiplyScalar(s), _sy, _sz.multiplyScalar(s)).setPosition(x, y + 0.02, z);
    ST.mesh.setMatrixAt(ST.n, _sm); ST.at.array[ST.n++] = ST.born[r];
  }
  D.reset = function () {
    if (ST) { ST.mesh.removeFromParent(); ST.mesh.geometry.dispose(); ST.mesh.material.map.dispose(); ST.mesh.material.dispose(); ST.mesh.dispose(); ST = null; }
    ["near", "far", "dead"].forEach(function (k) { if (D[k]) { try { D[k].dispose(); } catch (e) {} D[k] = null; } });
    D.on = false; D.deadDirty = true; D.farN = 0;
  };
  // (a row; none: rows were taken off the field, or freed and given out again)
  D.died = function (r) { if (r == null && D.on) { D.inDead.fill(0); if (ST) ST.born.fill(0); } D.deadDirty = true; };
  /* THE HAND-OFF. The rig takes the instance's stride (promotion), or the
     instance takes the rig's (demotion), so the legs do not jump. */
  D.handoff = function (r, m, promote) {
    if (!D.on || !CL || !m || !m.char) return;
    const c = CBZ.crowdGPU.clip(D.clipOf[r] || CL.walk.index) || CL.walk;
    const ch = m.char;
    if (promote) {
      if (c.speed > 0) ch.phase = c.phase0 + D.ph[r] * TAU;
    } else if (ch.phase != null && c.speed > 0) {
      let p = (ch.phase - c.phase0) / TAU;
      D.ph[r] = p - Math.floor(p); D.phT[r] = D.clk;
    }
  };
  D.audit = function () {
    return { on: D.on, why: D.why || null, counts: D.counts, ms: Math.round(D.ms * 100) / 100, nearR: D.nearR,
      crowd: CBZ.crowdGPU ? CBZ.crowdGPU.audit() : null };
  };
  return D;
})();
