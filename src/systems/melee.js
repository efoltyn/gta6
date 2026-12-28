/* ============================================================
   systems/melee.js — CBZ.melee: HOW PEOPLE FIGHT, the deciding half.

   Owner: "When you take over as a person you can actually punch and fight.
   The human build of the game can't fight well. The way humans fight needs
   to be much, much improved." — every game, because the city, the jail and
   NPC War share one human.

   What was there: systems/verbs_strike.js already landed a blow on the real
   rig (the fist meets the jaw on the frame it gets there) and posed it from
   the feet up (entities/meleeposes.js). What DECIDED the blows was thin and
   split three ways:
     · two NPC brains: combat_iq's IQ.melee (city peds, NPC War) was a
       five-state timer — close, circle, windup, swing — whose "swing" was a
       number subtracted from hp (NPC War never threw a punch on a rig at
       all), and verbs_strike's Fighter (jail, cage) threw jab-cross combos
       at one man and nothing else: no kicks, no feints, no clinch, no
       tackle, no reading what is open, no tiring to speak of, nobody ever
       gave up, and five men on one stood in a queue in front of him;
     · three player front-ends with three control schemes: the jail's click
       cycled jab-cross-hook, the city had LMB combo / RMB heavy / hold-RMB
       guard, and NPC War's possessed man subtracted 8 hp from whoever stood
       nearest every half second with no swing at all.

   This file is the one place those decisions live now:

     THE FIGHTER (V.fighter(a, o) -> F; F.tick(dt, target, o)) — every AI
       fist fight in every game. Measures range in three bands (kick, punch,
       clinch) and keeps the one it wants; reads the other man's wind-up and
       covers, slips, pulls or steps out after a human reaction time that
       gets slower when he is rocked; throws combinations that go where it is
       OPEN (a high guard gets the body and the legs, a rocked man gets the
       head, a dead leg gets kicked again), feints to draw the guard, counters
       off a slip, punishes a parried arm, kicks from outside, knees and
       elbows inside, shoots a tackle if he is that kind of fighter, and gets
       on a man who is down. Tires (every blow costs, a whiff costs more, a
       body shot takes it away), guards up and backs off when hurt, and with
       o.quit he gives up (yields) or runs (flees) when he is beaten.
     THE RING (M.ring(target)) — everybody fighting one man. Two or three are
       on him at a time and change places when they blow; the rest move round
       him out of his reach, run in to shove or haul at him, get his arms from
       behind, or have no stomach for it and stand off; one of those goes and
       drags a friend off a man who has had enough (direct()).
     THE MAN IN THE MIDDLE (F.beset) — turns to whoever is about to hit him,
       gives ground, gets his back to a wall, covers his head when it rains,
       comes out of it swinging, and curls up when he is down.
     THE BOUT (M.bout) — the fighter as combat_iq's IQ.melee: city peds and
       NPC War fight with it, and the page keeps its own damage.
     THE PLAYER (M.trigger(down) / M.pick) — the one control grammar: one
       attack button and the movement you are already doing.
         tap                 a quick strike (jab, cross, hook, body — the
                             combination rolls on while you keep tapping)
         tap + forward       the step-in power cross
         tap + sprint fwd    a tackle (on a man 1.4-3.4 m in front)
         tap + sideways      the hook from that side
         tap + back          the push kick (teep) that makes room
         chest to chest      uppercut, hook, knee, elbow
         HOLD                the guard (raised in the last beat before his
                             blow it is a PARRY: his arm is thrown wide)
         release a hold      the power shot: overhand (fwd), liver hook
                             (side), roundhouse (back), uppercut (close),
                             power cross (still)
         a man on the floor  ground and pound
         a weapon in hand    bat swings, knife slashes and stabs, rifle butt
       Touch: the attack button and the stick, nothing else.
     M.drive(actor, input, o) — the same grammar for a page that owns its own
       actors and input (NPC War's possessed man).

   Loads after systems/verbs_strike.js (the "verbs" studio pack carries it).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const V = CBZ.verbs = CBZ.verbs || {};
  const M = CBZ.melee = CBZ.melee || {};
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const TAU = Math.PI * 2;
  const MPf = () => CBZ.meleePoses || null;

  function isPlayer(a) { return !!a && (a.isPlayer === true || a === CBZ.player); }
  // the actor adapter: verbs.js's when it is loaded, a small one otherwise
  function bod(a) {
    if (!a) return null;
    if (typeof V.body === "function") { const B = V.body(a); if (B) return B; }
    let B = a._mlB;
    if (B) return B;
    B = a._mlB = {
      a,
      get isPlayer() { return isPlayer(a); },
      get ch() { return isPlayer(a) ? (CBZ.playerChar || null) : ((a.char && a.char.parts) ? a.char : null); },
      get pos() { return isPlayer(a) ? CBZ.player.pos : (a.pos || (a.group && a.group.position) || null); },
      yaw() { const ch = this.ch; return ch && ch.group ? ch.group.rotation.y : (a.yaw || 0); },
      face(y, k) { const ch = this.ch; if (!ch || !ch.group) return; let d = (y - ch.group.rotation.y) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; ch.group.rotation.y += d * (k >= 1 ? 1 : k); },
      dead() { return isPlayer(a) ? !!(CBZ.player && CBZ.player.dead) : !!a.dead; },
      down() { const ch = this.ch; return (!isPlayer(a) && a.ko > 0) || !!(ch && (ch.koPose || (ch.fall && ch.fall.on))); },
      hpRatio() { const hp = a.hp, mx = a.maxHp || a.hpMax || 100; return hp == null ? 1 : clamp01(hp / mx); },
    };
    return B;
  }
  function hpRatio(B) { return B && typeof B.hpRatio === "function" ? B.hpRatio() : 1; }
  function condOf(a) { return typeof V.condition === "function" ? V.condition(a) : null; }
  function reach(kind, a, w) { return typeof V.reachOf === "function" ? V.reachOf(kind, a, w) : 1.25; }
  function nowS() { return typeof V.strikeClock === "function" ? V.strikeClock() : (CBZ.now || 0) / 1000; }

  function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  V.fighterRng = mulberry;

  /* ============================================================
     THE RING — everybody fighting one man
     ============================================================ */
  const RINGS = new Map();          // target -> ring
  const R_OUT = 1.95, R_HANG = 3.2; // m from him: the ones waiting for a way in, the ones who would rather not
  const ACTS = { shove: 1, haul: 1, pin: 1, pull: 1 };
  function ringOf(t) { return RINGS.get(t) || null; }
  M.ring = function (t) { const r = ringOf(t); return r ? r.m.map((F) => F.a) : []; };
  const wrap = (d) => { d %= TAU; return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d; };
  function prune(r, t, now) {
    for (let i = r.m.length - 1; i >= 0; i--) {
      const F = r.m[i];
      const B = bod(F.a);
      if (F.target !== t || now - F.ringT > 0.59 || F.quit || !B || B.dead() || B.down()) { r.m.splice(i, 1); F.inRing = null; }
    }
    if (!r.m.length) RINGS.delete(t);
  }
  function joinRing(F, t, now) {
    let r = RINGS.get(t);
    if (!r) { r = { m: [], t: now, act: null, actT: 1.0, actFor: 0, downT: 0, wx: 0, wz: 0, lead: 0.3, leadT: 3 }; RINGS.set(t, r); }
    F.ringT = now;
    if (F.inRing !== r) { if (F.inRing) leaveRing(F); r.m.push(F); F.inRing = r; F.role = "in"; F.roleT = 0; F.outT = 0; r.t = now - 1; }
    if (now - r.t > 0.24) { r.t = now; prune(r, t, now); direct(r, t); }
    return r;
  }
  function leaveRing(F) {
    const r = F.inRing;
    if (!r) return;
    const i = r.m.indexOf(F);
    if (i >= 0) r.m.splice(i, 1);
    if (r.act === F) r.act = null;
    F.inRing = null; F.role = "in";
    if (!r.m.length) RINGS.forEach((v, k) => { if (v === r) RINGS.delete(k); });
  }
  /* WHO DOES WHAT, four times a second for the ring as one:
       in     on him: may throw when he likes, for a few seconds, till he blows
       out    round him just past his reach, moving, feinting, looking for a way in
       hang   the one in four who would rather not
       shove  runs in, puts both hands in him, gets out
       haul   gets a fistful of his clothes and pulls him off his feet
       pin    gets both his arms from behind, and the others have him open
       pull   it has gone far enough: he goes and drags his friend off
     and where: the places round him shared out evenly in the order they already
     stand, the circle drifting, a wall at his back taking its part of it. */
  const _ord = [];
  function direct(r, t) {
    const L = r.m, n = L.length, Bt = bod(t), el = 0.25;
    if (!n || !Bt || !Bt.pos) return;
    const down = Bt.down(), tp = Bt.pos, tyaw = Bt.yaw(), pinned = !!(V.pinOf && V.pinOf(t));
    r.downT = down ? r.downT + el : 0;
    if ((r.leadT -= el) <= 0) { r.leadT = 2.5 + 3 * L[0].rng(); r.lead = -r.lead; }
    const hangN = n < 4 ? 0 : (n + 1) >> 2;
    let inN = 0;
    for (let i = 0; i < n; i++) {
      const F = L[i], p = bod(F.a).pos, dx = p.x - tp.x, dz = p.z - tp.z;
      F.rd = Math.hypot(dx, dz); F.ra = Math.atan2(dx, dz);
      let rank = 0;
      for (let j = 0; j < n; j++) if (L[j].bold < F.bold || (L[j].bold === F.bold && j < i)) rank++;
      if (rank < hangN) { if (F.role === "in" || F.role === "out") F.role = "hang"; } else if (F.role === "hang") F.role = "out";
      if (F.role === "in") {
        F.roleT -= el;
        const c = condOf(F.a);
        if (n > 2 && (F.roleT <= 0 || F.stam < 0.2 || (c && c.daze > 0.55))) { F.role = "out"; F.outT = 1.0 + 2.2 * F.rng(); } else inN++;
      } else if (F.outT > 0) F.outT -= el;
    }
    const most = Math.min(n - hangN, down ? Math.min(4, 1 + (n >> 1)) : n >= 6 ? 3 : 2);
    while (inN < most) {
      let best = null, bs = -1e9;
      for (let i = 0; i < n; i++) {
        const F = L[i];
        if (F.role !== "out") continue;
        const s = F.bold - 0.7 * F.rd - 0.5 * Math.max(0, F.outT) - 0.35 * Math.cos(F.ra - tyaw);
        if (s > bs) { bs = s; best = F; }
      }
      if (!best) break;
      best.role = "in"; best.roleT = 2.6 + 3.2 * best.rng(); inN++;
    }
    // one man at a time does something else than hit him
    const X = r.act;
    if (X) { r.actFor += el; if (!ACTS[X.role] || r.actFor > 2.8 || down !== (X.role === "pull")) { if (ACTS[X.role]) { X.role = "out"; X.outT = 1; } r.act = null; } }
    r.actT -= el;
    if (!r.act && r.actT <= 0 && n > 2) {
      let best = null, bs = -1e9, back = 0;
      const u = L[0].rng();
      if (down) {
        if (r.downT > 2.6) for (let i = 0; i < n; i++) if (L[i].role === "hang" && -L[i].rd > bs) { bs = -L[i].rd; best = L[i]; }
        if (best) {
          best.friend = null;
          for (let i = 0; i < n; i++) if (L[i].role === "in" && (!best.friend || L[i].bold > best.friend.bold)) best.friend = L[i];
          if (best.friend) { best.role = "pull"; r.act = best; r.actFor = 0; }
        }
        r.actT = 0.8;
      } else {
        for (let i = 0; i < n; i++) {
          const F = L[i];
          if (F.role !== "out" || F.weapon || F.rd > 3.4) continue;
          const beh = -Math.cos(F.ra - tyaw), s = beh + 0.6 * F.rng() + 0.3 * F.bold - 0.3 * F.rd;
          if (s > bs) { bs = s; best = F; back = beh; }
        }
        if (best) { best.role = back > 0.55 && !pinned && !Bt.isPlayer && u < 0.42 ? "pin" : u < 0.72 ? "haul" : "shove"; best.outT = 0; r.act = best; r.actFor = 0; }
        r.actT = 0.7 + 1.5 * L[0].rng();
      }
    }
    // ---- the places
    const wall = r.wx || r.wz, wa = wall ? Math.atan2(r.wx, r.wz) : 0;
    _ord.length = 0;
    for (let i = 0; i < n; i++) {
      const F = L[i];
      if (F.role === "hang" || F.role === "pull") { F.brg = F.ra + 0.12 * r.lead; continue; }
      F.rk = wall ? (wrap(F.ra - wa) + TAU) % TAU : F.ra;
      let k = _ord.length;
      while (k > 0 && _ord[k - 1].rk > F.rk) { _ord[k] = _ord[k - 1]; k--; }
      _ord[k] = F;
    }
    const m = _ord.length;
    if (!m) return;
    if (wall) { const arc = TAU - 2.3; for (let i = 0; i < m; i++) _ord[i].brg = wa + 1.15 + (i + 0.5) * arc / m; }
    else {
      const st = TAU / m;
      let sx = 0, sz = 0;
      for (let i = 0; i < m; i++) { const e = _ord[i].rk - i * st; sx += Math.sin(e); sz += Math.cos(e); }
      const a0 = Math.atan2(sx, sz) + (m > 2 ? r.lead : 0);
      for (let i = 0; i < m; i++) _ord[i].brg = a0 + i * st;
    }
    _ord.length = 0;
  }
  // how many of the ring have a blow in the air right now
  function swingers(r, self) {
    let n = 0;
    for (let i = 0; i < r.m.length; i++) {
      const F = r.m[i];
      if (F === self) continue;
      const S = typeof V.strikeOf === "function" ? V.strikeOf(F.a) : null;
      if (S && S.p < 0.62) n++;
    }
    return n;
  }
  // how many men are on THIS man (his own ring as a target)
  M.attackersOn = function (a) { const r = ringOf(a); return r ? r.m.length : 0; };

  /* ============================================================
     THE FIGHTER
     ============================================================ */
  // combinations: k = the blows, w = weight, r = the range they are thrown
  // from ("mid" punching range, "close" inside it, "kick" outside it),
  // open = what they go after (guard: a high guard is up, head: he is
  // rocked, legs: his leg is going, any)
  const COMBOS = [
    { k: ["jab"], w: 1.0, r: "mid", open: "any" },
    { k: ["jab", "cross"], w: 1.6, r: "mid", open: "any" },
    { k: ["jab", "jab", "cross"], w: 0.8, r: "mid", open: "any" },
    { k: ["cross", "hook"], w: 0.9, r: "mid", open: "head" },
    { k: ["jab", "cross", "hook"], w: 0.8, r: "mid", open: "head" },
    { k: ["hook", "cross"], w: 0.5, r: "mid", open: "head" },
    { k: ["overhand"], w: 0.35, r: "mid", open: "head" },
    { k: ["jab", "body"], w: 0.8, r: "mid", open: "guard" },
    { k: ["body", "hook"], w: 0.9, r: "mid", open: "guard" },
    { k: ["bodyStraight", "hook"], w: 0.6, r: "mid", open: "guard" },
    { k: ["jab", "cross", "lowKick"], w: 0.5, r: "mid", open: "legs", kick: true },
    { k: ["upper", "hook"], w: 0.9, r: "close", open: "any" },
    { k: ["body", "upper"], w: 0.7, r: "close", open: "guard" },
    { k: ["elbow"], w: 0.35, r: "close", open: "head" },
    { k: ["knee", "knee"], w: 0.45, r: "close", open: "guard", kick: true },
    { k: ["elbow", "knee"], w: 0.3, r: "close", open: "any", kick: true },
    { k: ["kick"], w: 0.8, r: "kick", open: "any", kick: true },
    { k: ["lowKick"], w: 1.0, r: "kick", open: "legs", kick: true },
    { k: ["roundKick"], w: 0.5, r: "kick", open: "guard", kick: true },
    { k: ["jab", "cross"], w: 0.6, r: "kick", open: "any" },
  ];
  const WEAPON_COMBOS = {
    bat: [{ k: ["bat"], w: 1 }, { k: ["bat", "kick"], w: 0.3 }],
    knife: [{ k: ["slash"], w: 1 }, { k: ["stab"], w: 0.8 }, { k: ["slash", "stab"], w: 0.6 }],
    rifle: [{ k: ["butt"], w: 1 }, { k: ["butt", "kick"], w: 0.4 }],
    shield: [{ k: ["shieldFace"], w: 1 }, { k: ["shieldFace", "shieldEdge"], w: 0.8 }, { k: ["shieldEdge", "shieldSweep"], w: 0.5 }, { k: ["shieldSweep", "shieldFace"], w: 0.4 }],
  };
  function weaponClass(w) {
    if (!w) return null;
    const k = w.kind || "";
    if (k === "hatchet" || k === "pickaxe") return "bat";                      // (an edge on the end of a handle: it is swung)
    if (w.blade || k === "knife" || k === "shank") return "knife";
    if (k === "rifle" || k === "carbine" || k === "ak47" || k === "gun") return "rifle";
    return "bat";
  }
  const COST = { jab: 0.05, cross: 0.08, body: 0.08, bodyStraight: 0.07, hook: 0.09, upper: 0.09, overhand: 0.12,
    elbow: 0.07, knee: 0.09, shieldFace: 0.11, shieldEdge: 0.10, shieldSweep: 0.10, kick: 0.11, lowKick: 0.10, roundKick: 0.15, headbutt: 0.08, bat: 0.13, slash: 0.06, stab: 0.07, butt: 0.10 };
  const WINDOW = 2.0, MAXN = 4;

  function Fighter(a, o) {
    o = o || {};
    this.a = a;
    STATS.fighters++;
    this.skill = clamp01(o.skill != null ? o.skill : (a.skill != null ? a.skill : 0.5));
    this.aggr = clamp01(o.aggression != null ? o.aggression : 0.55);
    this.rng = o.rng || mulberry(o.seed != null ? o.seed : ((Math.random() * 1e9) | 0));
    this.nerve = clamp01(o.nerve != null ? o.nerve : 0.35 + 0.3 * this.aggr + 0.25 * this.skill + (this.rng() - 0.5) * 0.2);
    // HOW he fights: a boxer stays on the punches, a kicker kicks from
    // outside, a brawler swings wide and shoots tackles
    const r = this.rng();
    this.style = o.style || (this.skill > 0.6 ? (r < 0.55 ? "boxer" : "kicker") : this.aggr > 0.6 && r < 0.45 ? "brawler" : r < 0.3 ? "kicker" : "boxer");
    // and how he stands: a schooled man low on his legs with his hands at his face, one who
    // never learned it taller, his elbows out and his hands wherever they are
    const c0 = bod(a), q = (r * 7.31) % 1, green = clamp01(1.15 - 1.3 * this.skill);
    if (c0 && c0.ch) c0.ch.gd = { deep: 0.085 - 0.03 * green + 0.03 * (q - 0.5), wide: clamp01(green * (0.35 + 0.9 * ((q * 5.7) % 1)) + (this.style === "brawler" ? 0.25 : 0)), low: clamp01((this.style === "kicker" ? 0.35 : 0) + 0.8 * green * ((q * 3.3) % 1)), pace: 0.84 + 0.34 * ((q * 3.3) % 1) };
    // his chin (how much it takes to switch him off) is his, off the same seed
    if (a._chinRoll == null && !(a.chin > 0)) { try { a._chinRoll = this.rng(); } catch (e) { /* frozen */ } }
    this.state = "guard";
    this.combo = null; this.ci = 0;
    this.restT = 0.4 + this.rng() * 0.5;
    this.stam = 1;
    this.clock = 0;
    this.log = new Float64Array(8); this.logN = 0;
    this.readN = -1; this.defT = -1; this.defKind = null; this.defDir = 1; this.defAt = -9;
    this.stepCD = 0;
    this.act = { type: null, kind: null, arm: null, dir: 0, x: 0, z: 0 };
    this.tel = { kind: null, prog: 0, dur: 0, impactIn: 0, n: 0 };
    this.thrown = 0; this.landed = 0; this.blocked = 0; this.whiffs = 0;
    this.feintT = 0; this.counterT = 0; this.coverT = 0;
    this.quit = null; this.judgeT = 0;
    this.target = null; this.inRing = null; this.ringT = -9;
    this.goal = { x: 0, z: 0, on: false };
    this.tpx = null; this.tpz = 0; this.tvx = 0; this.tvz = 0;
    this.weapon = o.weapon || null;
    this.goT = 0.3 + 0.9 * this.rng(); this.stuckT = 0; this.dareT = 0;                             // (till he goes in with the knife; since one went into him; bold enough to go for the man who has it)
    this.grapple = o.grapple != null ? o.grapple : a.grapple != null ? a.grapple : 0;             // how readily he takes hold of a man (0: never; the page sets a.grapple)
    this.gnpLeft = null; this.wonT = 0;
    // his place in a crowd round one man (direct), and what a crowd round him has done to him (beset)
    this.bold = 0.5 * this.aggr + 0.35 * this.nerve + 0.25 * this.rng(); this.far = this.rng();
    this.role = "in"; this.roleT = 0; this.outT = 0; this.rd = 0; this.ra = 0; this.rk = 0; this.brg = 0; this.friend = null; this.calmT = 0;
    this.heat = 0; this.hideT = 0; this.wallT = 0; this.turnT = 0; this.near = 0; this.foe = null; this.hitBy = null; this.hitAt = -9;
    this.wall = { on: false, x: 0, z: 0, nx: 0, nz: 0 }; this.lean = 0;
    this.sqT = -1; this.said = false;                                                              // (squaring up before the first blow: -1, not yet looked at)
    this.mate = null; this.mateT = 0; this.lookT = this.rng();                                     // (one of his own on the floor he is getting up)
    this.glT = 0.4 + q;                                                                            // (till he looks round)
    this._o = null; this._land = null; this._whiff = null; this._block = null;
  }
  M.Fighter = Fighter;
  // what every fighter on the page has done (a probe reads it; cheap counters)
  const STATS = { fighters: 0, thrown: 0, landed: 0, blocked: 0, kos: 0, quits: 0 };
  M.audit = function () { return { fighters: STATS.fighters, thrown: STATS.thrown, landed: STATS.landed, blocked: STATS.blocked, kos: STATS.kos, quits: STATS.quits, rings: RINGS.size }; };
  Fighter.prototype.recent = function () {
    let n = 0;
    for (let i = 0; i < this.log.length; i++) if (this.log[i] > 0 && this.clock - this.log[i] < WINDOW) n++;
    return n;
  };
  Fighter.prototype.telegraph = function () { return typeof V.telegraphOf === "function" ? V.telegraphOf(this.a, this.tel) : null; };
  Fighter.prototype.leave = function () { leaveRing(this); this.target = null; const B = bod(this.a), ch = B && B.ch; if (ch) { ch.wary = ch.knifeOut = ch.glance = ch.loose = 0; if (!B.isPlayer) ch.fightStance = false; } };

  // HAS HE HAD ENOUGH? Checked about once a second; once he has decided he
  // stays decided. Hurt, outnumbered, been on the floor — against his nerve.
  Fighter.prototype.judge = function (B, c) {
    if (this.clock - this.judgeT < 1.0) return null;
    this.judgeT = this.clock;
    const hp = hpRatio(B);
    // gassed alone is not beaten (a tired man covers and holds on); hurt is
    const hurt = Math.max(c ? c.daze * 1.1 : 0, c ? c.wind * 0.6 : 0, 1 - hp) + 0.15 * (1 - this.stam);
    const on = M.attackersOn(this.a);
    let p = 0;
    if (hurt > 0.85) p += 0.3;
    else if (hurt > 0.65) p += 0.08;
    if (c && c.downs >= 2) p += 0.15 * (c.downs - 1);
    if (on >= 3) p += 0.12 * (on - 2);
    p *= 1.4 - this.nerve;
    if (p <= 0 || this.rng() >= p) return null;
    return this.rng() < 0.35 + 0.4 * (1 - this.aggr) ? "yield" : "flee";
  };

  Fighter.prototype.tick = function (dt, target, o) {
    o = o || {};
    const a = this.a, B = bod(a), ch = B && B.ch;
    this.clock += dt;
    const A = this.act;
    A.type = null;
    if (!B || B.dead() || !target) { this.leave(); return null; }
    if (B.down()) {
      this.state = "guard"; this.combo = null; this.feintT = 0; this.hideT = 0;
      if (ch && ch.fall && ch.fall.on && !ch.fall.ko && !B.isPlayer) onFloor(a, nowS());
      const MP = MPf(), over = ringOf(a), f = ch && ch.fall;
      if (MP && MP.curl && over && over.m.length > 1 && f && f.phase === "down" && !f.ko) for (let i = 0; i < over.m.length; i++) if (over.m[i].rd < 1.7) { MP.curl(ch, 0.6); break; }
      return null;
    }
    if (typeof V.tieOf === "function") {
      const T = V.tieOf(a);
      if (T) return this.tieTick(dt, T, target, o);
      if (a._verbS) return null;                                  // somebody's hands are on him, or his on somebody
      if (V.holdOf && V.holdOf(a)) { this.state = "guard"; this.combo = null; this.goal.on = true; this.goal.x = B.pos.x; this.goal.z = B.pos.z; if (this.inRing) this.ringT = nowS(); return null; }
    }
    const on = ringOf(a), many = !!on && on.m.length > 1;
    if (many) target = this.pickFoe(dt, on, target, B);
    const Bt = bod(target);
    if (!Bt || !Bt.pos || Bt.dead()) { this.leave(); return null; }
    if (this.target !== target) { leaveRing(this); this.target = target; this.tpx = null; }
    this._o = o;
    if (o.weapon !== undefined) this.weapon = o.weapon;
    const mine = typeof V.strikeOf === "function" ? V.strikeOf(a) : null;
    const c = condOf(a);
    const now = nowS();

    // ---- STAMINA: every blow costs it, the guard and a breath give it back
    const regen = (mine ? 0.015 : this.state === "rest" ? 0.11 : 0.075) * (1 - 0.5 * clamp01(c ? c.wind : 0));
    this.stam = Math.min(1, this.stam + dt * regen);
    if (ch) ch.winded = clamp01(1 - this.stam * 1.25);
    const ap = B.pos, tp = Bt.pos;
    const dx = tp.x - ap.x, dz = tp.z - ap.z, dist = Math.hypot(dx, dz) || 1e-4;
    const ux = dx / dist, uz = dz / dist;
    // his drift: is he backing off (cut him off) or coming on
    if (this.tpx != null && dt > 0) {
      const k = Math.min(1, dt * 6);
      this.tvx += ((tp.x - this.tpx) / dt - this.tvx) * k; this.tvz += ((tp.z - this.tpz) / dt - this.tvz) * k;
    }
    this.tpx = tp.x; this.tpz = tp.z;

    // ---- HAS HE HAD ENOUGH?
    if (!this.quit && o.quit) { this.quit = this.judge(B, c); if (this.quit) { STATS.quits++; this.quitT = 0; } }
    if (this.quit) {
      leaveRing(this);
      this.quitT = (this.quitT || 0) + dt;
      // it wears off: a man who gave up a fight is not a man who never fights
      // again (his own brain still decides whether he comes back)
      if (this.quitT > 10) {
        if (ch && this.quit === "yield") ch.handsUp = false;
        this.quit = null; this.stam = Math.max(this.stam, 0.5);
      } else {
        if (ch) { ch.fightStance = false; if (this.quit === "yield") ch.handsUp = true; }
        A.type = this.quit;
        this.goal.on = true;
        if (this.quit === "flee") { this.goal.x = ap.x - ux * 8; this.goal.z = ap.z - uz * 8; }
        else { this.goal.x = ap.x; this.goal.z = ap.z; }
        return A;
      }
    }
    if (ch) ch.fightStance = true;
    // HE GAVE UP: hands up or running, you do not keep hitting him
    const hisF = target._vfS;
    if (hisF && hisF.quit) {
      leaveRing(this);
      this.combo = null; this.state = "guard";
      this.goal.on = true; this.goal.x = ap.x; this.goal.z = ap.z;
      return null;
    }
    const ring = joinRing(this, target, now);
    if (this.calmT > 0) this.calmT -= dt;
    if (this.stuckT > 0) this.stuckT -= dt;
    const shiv = !!V.isShiv && V.isShiv(this.weapon), steel = !this.weapon && !Bt.down() && !!V.isShiv && V.isShiv(heldBy(target));
    if (ch) { V.armed(ch, this.weapon); ch.wary = steel ? 1 : 0; }
    if (ch) ch.loose = this.calmT > 0 || this.role === "hang" ? 1 : Bt.down() ? 0.8 : this.role === "out" ? 0.55 : 0;
    if (ch) this.lookRound(ch, dt, Bt.down() ? 1.5 : this.role === "hang" ? 1.1 : this.role === "out" ? 0.6 : 0);
    this.lean = typeof V.leanTo === "function" && !Bt.down() ? Math.max(0, V.leanTo(target, ap)) : 0;      // (bent double he is nearer than his feet are)

    if (this.mate && !mine) { const act = this.lift(B, dt); if (act !== undefined) return act; }
    else if (o.perform && FLOOR.length && !mine && (this.role !== "in" || ring.m.length > 1 || dist > 2.6)) this.lookFor(B, dt);
    if (Bt.down()) return this.overHim(dt, dist, ux, uz, o, target, ring, mine, B, Bt);
    this.gnpLeft = null; this.wonT = 0;
    if (!mine) B.face(Math.atan2(dx, dz), Math.min(1, dt * 8));

    if (many) { const act = this.beset(dt, on, B, c, o, mine); if (act !== undefined) return act; }
    else { this.near = 0; this.hideT = 0; if (this.heat > 0) this.heat -= 0.5 * dt; }

    /* SQUARING UP. Nobody who has not been hit walks straight on to another man's fists.
       They stop out of reach and each lets the other know what he thinks of him, until
       one of them has had enough of that. A blow, or a step inside, ends it. */
    if (this.sqT < 0) this.sqT = many || steel || shiv || o.square === false || !(dist > 1.9) || this.hitAt > 0 ? 0 : (0.4 + 1.6 * this.rng()) * (1.3 - this.aggr);
    if (this.sqT > 0) {
      if (dist < 3.2) this.sqT = Math.max(0, this.sqT - dt);
      if (many || mine || this.hitAt > 0 || dist < 1.5) this.sqT = 0;
      else {
        if (!this.said && dist < 4.6) { this.said = true; if (this.rng() < 0.75) this.jeer(); }
        return this.footwork(dt, dist, ux, uz, 2.15, o, target, ring);
      }
    }

    // ---- a feint is a blow pulled back before it is thrown
    if (this.feintT > 0) {
      this.feintT -= dt;
      if (this.feintT <= 0 && typeof V.cancelStrike === "function") V.cancelStrike(a);
      return null;
    }
    if (this.counterT > 0) this.counterT -= dt;
    if (this.coverT > 0) {
      this.coverT -= dt;
      if (typeof V.block === "function") V.block(a, 0.12);
    }

    // ---- DEFENCE: read the wind-up, answer after a human reaction time
    const daze = c ? c.daze : 0;
    const tel = this.threat(target, ring);
    if (tel && tel.n !== this.readN && tel.prog < 0.45) {
      this.readN = tel.n;
      // rocked men react late; a tired one too
      this.defT = (0.30 - 0.12 * this.skill) * (1 + 0.7 * daze + 0.3 * (1 - this.stam)) + (this.rng() - 0.5) * 0.06;
      this.defAt = this.clock;
      this.defDir = this.rng() < 0.5 ? -1 : 1;
      const MP = MPf();
      const lvl = MP && tel.kind ? MP.levelOf(tel.kind) : "head";
      const r = this.rng();
      const hurt = daze > 0.45 || hpRatio(B) < 0.35;
      if (hurt && r < 0.7) this.defKind = "cover";
      else if (lvl === "legs") this.defKind = r < 0.5 ? "back" : "block";
      else if (lvl === "body") this.defKind = r < 0.55 ? "back" : "pull";
      else {
        const pBlock = 0.55 - 0.25 * this.skill, pSlip = 0.25 + 0.25 * this.skill;
        this.defKind = r < pBlock ? "block" : r < pBlock + pSlip ? "slip" : r < pBlock + pSlip + 0.12 ? "duck" : "pull";
      }
    }
    if (this.defT >= 0) {
      this.defT -= dt;
      if (this.defT < 0) {
        this.defT = -1;
        // A punch lands 0.1-0.15 s after it starts: nobody reacts to the
        // FIRST one. What a fighter reacts to is the exchange: he saw it start,
        // and after his reaction time he covers or moves for the shots behind it.
        if (this.clock - this.defAt < 0.65 && !mine && dist < reach("overhand", target) + 0.4 &&
            this.rng() < (0.35 + 0.6 * this.skill) * (1 - 0.5 * daze)) {
          A.type = this.defKind === "block" || this.defKind === "cover" ? "block" : this.defKind === "back" ? "step" : "slip";
          A.kind = this.defKind; A.dir = this.defDir;
          if (A.type === "step") { A.x = -ux; A.z = -uz; A.dir = -1; }
          this.state = "guard"; this.combo = null;
          // a man who made it miss throws back into the hole
          if ((A.type === "slip" || A.kind === "back") && this.rng() < 0.25 + 0.55 * this.skill) this.counterT = 0.35;
          return this.perform(o, target);
        }
      }
    }

    // ---- OFFENCE
    const rJab = reach("jab", a), rClose = reach("upper", a) + 0.15, rKick = reach("kick", a) + 0.55;
    const wcls = shielded(this.a) ? "shield" : weaponClass(this.weapon);
    const rWeap = wcls === "bat" ? reach("bat", a, this.weapon) : wcls === "rifle" ? reach("butt", a) : wcls === "knife" ? reach("slash", a, this.weapon) : wcls === "shield" ? reach("shieldFace", a) : rJab;
    const near0 = dist - this.lean;
    const rWant = shiv ? 1.75 : wcls ? rWeap - 0.1 : this.style === "kicker" ? rJab + 0.4 : this.style === "brawler" ? rJab - 0.15 : rJab;
    if (this.role !== "in" && !many) {
      this.combo = null; this.state = "guard";
      return mine && mine.p < 0.62 ? null : this.outside(dt, dist, ux, uz, rWant, o, target, ring, Bt);
    }
    if (steel) { const act = this.facingSteel(dt, dist, ux, uz, target, o, mine, Bt, hisF, ring); if (act !== undefined) return act; }
    if (shiv && !mine) { const act = this.goIn(dt, near0, target, o, ring, Bt); if (act !== undefined) return act; }
    if (this.state === "combo") {
      if (mine && mine.p < 0.62) return null;                   // let this one finish its beat
      if (this.ci >= this.combo.length) {
        this.state = "rest";
        this.restT = (0.45 + this.rng() * 0.8) * (1 + (1 - this.stam) * 1.4) * (1.2 - 0.4 * this.aggr) * (ring.m.length > 2 ? 0.5 : 1);      // (a crowd is braver than any man in it)
        return null;
      }
      if (this.recent() >= MAXN) return null;
      return this.strikeAct(this.combo[this.ci++], o, target);
    }
    if (this.state === "rest") {
      this.restT -= dt;
      if (this.restT > 0 && !(this.counterT > 0)) return this.footwork(dt, dist, ux, uz, rWant, o, target, ring);
      this.state = "guard";
    }
    if (mine) return null;
    if (this.grapple > 0 && this.grab(dt, dist, Bt, daze)) { A.type = "tackle"; A.kind = "grab"; return A; }
    // his own side of him first: nobody throws from where he happened to arrive
    if (ring.m.length > 1 && !many && !(this.counterT > 0) && Math.abs(wrap(this.brg - Math.atan2(-ux, -uz))) > 1.0) return this.footwork(dt, dist, ux, uz, rWant, o, target, ring);
    // the gap is open NOW: his arm thrown wide off a parry, or my counter
    const tc = condOf(target);
    const held = !!(V.pinOf && V.pinOf(target)), open = held || !!(tc && tc.openT > 0);
    const near = dist - this.lean, bent = this.lean > 0.22;
    if ((open || this.counterT > 0) && near < rJab + 0.45 && this.recent() < MAXN && this.stam > 0.1) {
      this.counterT = 0;
      this.combo = wcls ? WEAPON_COMBOS[wcls][0].k : held ? (this.rng() < 0.5 ? ["bodyStraight", "body"] : this.rng() < 0.5 ? ["body", "hook"] : ["knee"]) : this.rng() < 0.5 ? ["cross", "hook"] : this.rng() < 0.5 ? ["hook"] : ["body", "hook"];
      this.ci = 0; this.state = "combo";
      return this.strikeAct(this.combo[this.ci++], o, target);
    }
    const far = wcls ? rWeap + 0.6 : this.style === "kicker" ? rKick : rJab + 0.55;
    // a brawler shoots the takedown from outside (rate-limited against the player so brawlers don't spam tackles)
    const pTackleOk = !Bt.isPlayer || !(CBZ.player && ((CBZ.player._kdGrace || 0) > 0 || (CBZ.player._tackleCD || 0) > (CBZ.now || 0)));
    if (!wcls && this.style === "brawler" && pTackleOk && dist > 1.5 && dist < 3.2 && this.stam > 0.4 &&
        typeof V.tackle === "function" && this.rng() < (Bt.isPlayer ? 0.05 : 0.18) * dt * (0.5 + this.aggr)) {
      if (V.tackle(a, target, {})) {
        if (Bt.isPlayer && CBZ.player) CBZ.player._tackleCD = (CBZ.now || 0) + 12000;
        this.stam -= 0.2; this.thrown++; A.type = "tackle"; return A;
      }
    }
    if (near > far) return this.footwork(dt, dist, ux, uz, rWant, o, target, ring);
    if (this.stam < 0.18 || this.recent() >= MAXN) return this.footwork(dt, dist, ux, uz, rWant + 0.4, o, target, ring);
    // THE RING: two men swinging at him at once is a gang; the third waits
    // for an opening on his angle instead of queueing behind them
    if (ring.m.length > 2 && swingers(ring, this) >= (ring.m.length >= 6 ? 3 : 2)) {
      if (this.rng() < 0.6 * dt) return this.feint(o, target);
      return this.footwork(dt, dist, ux, uz, rWant, o, target, ring);
    }
    const want = (0.8 + 1.8 * this.aggr) * dt * (0.4 + 0.6 * this.stam) * (1 - 0.5 * daze) * (ring.m.length > 2 ? 1.7 : 1);
    if (this.rng() > want) return this.footwork(dt, dist, ux, uz, rWant, o, target, ring);
    // ---- what is OPEN on him
    const tch = Bt.ch;
    const guardUp = !!(tch && ((tch.blockK || 0) > 0.5 || tch.blockT > 0));
    const tf = target._vfS;
    const rocked = !!(tc && tc.daze > 0.4) || (tf && tf.stam < 0.3);
    const legs = !!(tc && tc.legs > 0.45);
    let combo;
    if (wcls) combo = pickW(WEAPON_COMBOS[wcls], this.rng);
    else {
      const band = near < rClose ? "close" : near > rJab + 0.25 ? "kick" : "mid";
      const kickW = this.style === "kicker" ? 1.8 : this.style === "brawler" ? 0.6 : 0.8;
      let tot = 0;
      for (let i = 0; i < COMBOS.length; i++) tot += comboW(COMBOS[i], band, guardUp, rocked, legs, kickW);
      let pick = this.rng() * tot;
      combo = COMBOS[0].k;
      for (let i = 0; i < COMBOS.length; i++) {
        const w = comboW(COMBOS[i], band, guardUp, rocked, legs, kickW);
        if (w <= 0) continue;
        pick -= w;
        if (pick <= 0) { combo = COMBOS[i].k; break; }
      }
      // a brawler throws it wide: the straights become hooks and overhands
      if (this.rng() < (ring.m.length > 2 ? 0.7 : this.style === "brawler" ? 0.5 : 0)) combo = combo.map((k) => (k === "cross" ? "overhand" : k === "jab" ? "hook" : k));
    }
    // doubled over: up into the face, a knee, or down on the back of his neck
    if (bent && !wcls && near < rJab) combo = this.rng() < 0.4 ? ["upper", "hook"] : this.rng() < 0.6 ? ["knee", "knee"] : ["overhand", "hook"];
    // with several of them on him it is not a boxing match: a boot to make room, or everything he has
    if (many && !wcls) combo = dist > rJab - 0.1 && this.rng() < 0.45 ? ["kick"] : this.rng() < 0.5 ? ["overhand", "hook"] : ["hook", "cross"];
    // FEINT first: show the jab, pull it, and throw into whatever he did about it
    if (!wcls && !many && this.rng() < 0.06 + 0.22 * this.skill && this.recent() < MAXN - 1) {
      this.combo = combo; this.ci = 0; this.state = "combo";
      return this.feint(o, target);
    }
    this.combo = combo; this.ci = 0; this.state = "combo";
    return this.strikeAct(this.combo[this.ci++], o, target);
  };
  function comboW(C, band, guardUp, rocked, legs, kickW) {
    if (C.r !== band) return 0;
    let w = C.w;
    if (C.kick) w *= kickW;
    if (C.open === "guard") w *= guardUp ? 2.6 : 0.8;
    else if (C.open === "head") w *= rocked ? 2.4 : guardUp ? 0.45 : 1;
    else if (C.open === "legs") w *= legs ? 2.6 : 1;
    return w;
  }
  function pickW(list, rng) {
    let tot = 0;
    for (let i = 0; i < list.length; i++) tot += list[i].w;
    let p = rng() * tot;
    for (let i = 0; i < list.length; i++) { p -= list[i].w; if (p <= 0) return list[i].k; }
    return list[0].k;
  }
  /* HE IS DOWN. Alone (or two of them): get on him and pound him out. A crowd
     puts the boot in: the ones who are in, in turn; the others stand over him. */
  Fighter.prototype.overHim = function (dt, dist, ux, uz, o, target, ring, mine, B, Bt) {
    const A = this.act, a = this.a, hf = Bt.ch && Bt.ch.fall, tp = Bt.pos, crowd = ring.m.length > 2;
    this.combo = null; this.state = "guard";
    if (this.role === "pull" && !mine) return this.pullOff(ring);
    if (!mine) B.face(Math.atan2(ux, uz), Math.min(1, dt * 6));
    if (mine || !o.perform || o.groundAndPound === false || this.calmT > 0 || (crowd && this.role !== "in")) {
      if (!mine && crowd && this.role === "hang" && ring.downT > 1.4 && this.rng() < 0.45 * dt) this.jeer("calm");
      return this.footwork(dt, dist, ux, uz, 1.45, o, target, ring);
    }
    if (this.gnpLeft == null) this.gnpLeft = Bt.isPlayer ? (1 + (this.rng() < 0.35 ? 1 : 0)) : o.mercy && hf && hf.ko && !crowd ? (this.rng() < 0.2 + 0.5 * this.aggr ? 1 + ((this.rng() * 3) | 0) : 0) : (3 + ((this.rng() * (3 + 4 * this.aggr)) | 0));
    if (this.gnpLeft <= 0 || typeof V.groundStrike !== "function") {
      this.roleT = 0;
      // he is out cold and that was enough: a street fight ends there (o.mercy: the page's own word that it does)
      if (o.mercy && hf && hf.ko && !Bt.isPlayer && (this.wonT += dt) > 1.0 + 2.2 * this.far) { this.leave(); A.type = "won"; return A; }
      if (dist > 1.2 && this.rng() < 0.35 * dt) this.jeer(this.rng() < 0.6 ? "come" : "point");      // get up
      return this.footwork(dt, dist, ux, uz, 1.5, o, target, ring);
    }
    const rising = !!(hf && hf.on && hf.phase === "getup") && !Bt.isPlayer && !B.isPlayer;
    const knee = (hf && hf.on && !hf.ko && !Bt.isPlayer && !B.isPlayer && (hf.variant === "kneel" || hf.variant === "liver")) || (rising && crowd);
    if (rising && dist < 0.85) return this.rush(B, -ux, -uz, 1.0 - dist);          // room for him to come up into
    if (knee && dist > 1.32) return this.rush(B, ux, uz, dist - 1.15);
    if (knee && this.grapple > 0 && !crowd) {
      // on one knee, not on his back: nobody can kneel on him. Bowl him over
      if (this.rng() < dt * 3.5 && V.bowl && V.bowl(a, target)) { A.type = "tackle"; A.kind = "bowl"; this.thrown++; return A; }
      return null;
    }
    if (dist > 2.0) { this.goal.on = true; this.goal.x = tp.x; this.goal.z = tp.z; return this.footwork(dt, dist, ux, uz, 1.2, o, target, ring); }
    if (this.rng() > (Bt.isPlayer ? (0.9 + 1.0 * this.aggr) : (1.6 + 2.4 * this.aggr) * (crowd ? 0.7 : 1)) * dt) return null;
    // on his feet over him: some men put the boot in before (or instead
    // of) getting down on him; a kicker mostly does, and a crowd always
    const boot = knee || crowd ? 1 : this.style === "kicker" ? 0.8 : 0.4;
    if ((!this.weapon || crowd || knee) && typeof V.groundKick === "function" && !(V.mountOf && V.mountOf(a)) && this.rng() < boot) {
      const fk = !knee && this.rng() < 0.45 ? "stomp" : "soccer";
      if (V.groundKick(a, target, { kind: fk, heavy: fk === "stomp", onLand: this.landFn(o), rng: this.rng })) {
        this.gnpLeft--; this.thrown++;
        this.stam = Math.max(0, this.stam - 0.07);
        A.type = "ground"; A.kind = fk;
        return A;
      }
      if (boot === 1) return dist > 1.1 ? this.rush(B, ux, uz, 0.3) : this.footwork(dt, dist, ux, uz, 1.3, o, target, ring);
    }
    if (!V.groundStrike(a, target, { onLand: this.landFn(o), rng: this.rng, weapon: this.weapon })) return this.footwork(dt, dist, ux, uz, 1.3, o, target, ring);
    this.gnpLeft--; this.thrown++;
    this.stam = Math.max(0, this.stam - 0.06);
    A.type = "ground"; A.kind = "gnp";
    return A;
  };
  // what he has in his hand, whoever he is
  function heldBy(t) {
    const F = t._vfS;
    if (F && F.weapon) return F.weapon;
    if (!isPlayer(t)) return null;
    const ad = adapterNow();
    if (!ad || !ad.context) return null;
    _held.weapon = null;
    try { ad.context(_held); } catch (e) { return null; }
    return _held.weapon;
  }
  const _held = { mode: "tap", fwd: 0, side: 0, back: 0, sprint: false, dist: 99, down: false, weapon: null, cuffed: false, n: 1 };
  /* HE HAS THE KNIFE. A slash to keep him honest, and then, when he is near enough
     and thinking about something else, all the way in (systems/wrestle.js V.knife). */
  Fighter.prototype.goIn = function (dt, near, target, o, ring, Bt) {
    if (!o.perform || !V.knife || this.state === "combo" || this.calmT > 0) return undefined;
    if (near < 2.3) this.goT -= dt * (this.state === "rest" ? 0.6 : 1);
    if (this.goT > 0 || near > 1.95 || this.stam < 0.2 || (ring.m.length > 1 && this.role !== "in")) return undefined;
    const K = V.knife(this.a, target, { weapon: this.weapon, rng: this.rng, onLand: this.landFn(o), n: Bt.isPlayer ? 2 + (this.rng() < 0.4 ? 1 : 0) : 3 + ((this.rng() * (2 + 3 * this.aggr)) | 0) });
    if (!K) { this.goT = 0.3; return undefined; }
    this.goT = 1.6 + 2.6 * this.rng(); this.state = "rest"; this.restT = 0.7 + 0.8 * this.rng(); this.combo = null;
    this.stam = Math.max(0, this.stam - 0.14); this.thrown++; STATS.thrown++;
    const A = this.act; A.type = "tackle"; A.kind = "knife";
    return A;
  };
  /* HE HAS NOT, AND THE OTHER MAN HAS. Out of its reach and staying there; a foot
     to keep him off; and only when the arm has just gone past does he go for him. */
  Fighter.prototype.facingSteel = function (dt, dist, ux, uz, target, o, mine, Bt, hisF, ring) {
    if (mine) return mine.p < 0.62 ? null : undefined;
    const A = this.act, tc = condOf(target);
    if (this.stuckT <= 0 && tc && tc.openT > 0 && dist < 1.7 && this.dareT <= 0 && this.rng() < 0.3 + 0.5 * this.nerve) this.dareT = 1.0;
    if (this.dareT > 0 && this.stuckT <= 0) { this.dareT -= dt; return undefined; }
    this.combo = null; this.state = "guard";
    if (this.stuckT <= 0 && dist > 1.15 && dist < 1.75 && this.recent() < 2 && this.rng() < (0.35 + 0.7 * this.aggr) * dt) return this.strikeAct("kick", o, target);
    this.stepCD -= dt;
    const want = this.stuckT > 0 ? 3.0 : 2.25;
    this.goal.on = true; this.goal.x = Bt.pos.x - ux * want; this.goal.z = Bt.pos.z - uz * want;
    if (this.stepCD > 0) return null;
    const s = this.rng() < 0.5 ? 1 : -1;
    if (dist < want - 0.2) {
      const side = 0.35 * s;                                        // back, and never quite straight back
      const wall = this.shutBehind(ux, uz);
      A.type = "step"; A.x = (wall ? 0 : -ux) + uz * (wall ? s : side); A.z = (wall ? 0 : -uz) - ux * (wall ? s : side); A.dir = -1; A.d = Math.min(0.52, want - dist + 0.1);
      const l = Math.hypot(A.x, A.z) || 1; A.x /= l; A.z /= l;
      this.stepCD = 0.24 + 0.16 * this.rng();
    } else if (dist > want + 0.6 && this.stuckT <= 0) { A.type = "step"; A.x = ux; A.z = uz; A.dir = 1; A.d = 0.3; this.stepCD = 0.5; }
    else if (this.rng() < 0.45) { A.type = "step"; A.x = uz * s; A.z = -ux * s; A.dir = 0; A.d = 0.3; this.stepCD = 0.45 + 0.3 * this.rng(); }
    else { this.stepCD = 0.2; return null; }
    void hisF; void ring;
    return this.perform(o, target);
  };
  Fighter.prototype.shutBehind = function (ux, uz) {
    const p = bod(this.a).pos;
    if (!CBZ.rayColliders) return false;
    _wh.hit = false;
    try { CBZ.rayColliders(p.x, (p.y || 0) + 1.0, p.z, -ux, 0, -uz, 0.9, _wh, _who); } catch (e) { return false; }
    return _wh.hit;
  };
  // his own quick steps, straight at it
  Fighter.prototype.rush = function (B, ux, uz, d) {
    this.goal.on = true; this.goal.x = B.pos.x; this.goal.z = B.pos.z;
    if (d <= 0.02 || (B.ch && B.ch.footStep && B.ch.footStep.on)) return null;
    const A = this.act;
    A.type = "step"; A.x = ux; A.z = uz; A.dir = 1; A.d = 0;
    V.step(this.a, ux, uz, Math.min(0.6, Math.max(0.2, d)), 0.27);
    return A;
  };
  // (a man who is already going goes)
  function shoved(res) {
    const c = condOf(res.target);
    if (!isPlayer(res.target) && c && res.strike.rng() < 0.10 + 0.8 * c.daze + 0.4 * c.wind) { res.reaction = "knockdown"; res.ko = false; }
  }
  // the ones who are not on him
  Fighter.prototype.outside = function (dt, dist, ux, uz, want, o, target, ring, Bt) {
    const a = this.a, B = bod(a), A = this.act, role = this.role;
    if (o.perform && (role === "shove" || role === "haul" || role === "pin")) {
      const at = role === "shove" ? 1.35 : role === "haul" ? 1.12 : 1.0;
      if (dist > at) return this.rush(B, ux, uz, dist - at + 0.12);
      let did = null;
      if (role === "pin") did = V.pin && V.pin(a, target, { rng: this.rng });
      if (!did && role !== "shove") did = V.haul && V.haul(a, target, { rng: this.rng });
      if (!did) did = V.strike(a, target, { kind: "shove", light: true, maxLunge: 0.4, rng: this.rng, power: 0.5 + 0.35 * this.aggr, onLand: shoved });
      this.role = "out"; this.outT = 1.2 + 2 * this.rng();
      this.stam = Math.max(0, this.stam - 0.05);
      if (!did) return null;
      A.type = "tackle"; A.kind = role;
      return A;
    }
    if (role === "out" && dist < 2.5 && this.rng() < 0.4 * dt) return this.feint(o, target);
    if (dist > 1.7 && this.rng() < (role === "hang" ? 0.12 : 0.22) * dt) this.jeer();
    return this.footwork(dt, dist, ux, uz, want, o, target, ring);
  };
  // the man he is on has all of his eyes; a man who is down, or somebody else's, does not (`much`: how often he looks up from him)
  Fighter.prototype.lookRound = function (ch, dt, much) {
    if (!much) { ch.glance = 0; return; }
    if ((this.glT -= dt) > 0) return;
    if (ch.glance) { ch.glance = 0; this.glT = (1.0 + 2.4 * this.rng()) / much; }
    else { ch.glance = (this.rng() < 0.5 ? -1 : 1) * (0.45 + 0.6 * this.rng()); this.glT = 0.35 + 0.6 * this.rng(); }
  };
  Fighter.prototype.jeer = function (kind) {
    const ch = bod(this.a).ch, MP = MPf(), r = this.rng();
    if (ch && MP && MP.taunt && !(ch.tauntT > 0) && !this.weapon) MP.taunt(ch, kind || (r < 0.4 ? "what" : r < 0.72 ? "point" : "come"));
  };
  /* ONE OF HIS OWN ON THE FLOOR. The men who are down and awake, as each is ticked
     (FLOOR); a man with nobody in his face goes over, gets hold of an arm and has him up. */
  const FLOOR = [];
  function onFloor(a, now) {
    for (let i = FLOOR.length - 1; i >= 0; i--) { if (FLOOR[i].a === a) { FLOOR[i].t = now; return; } if (now - FLOOR[i].t > 0.6 || now < FLOOR[i].t) FLOOR.splice(i, 1); }
    if (FLOOR.length < 12) FLOOR.push({ a, t: now, by: null });
  }
  const sameSide = (a, b) => a !== b && ((a.team != null && a.team === b.team) || (!!a.gang && a.gang === b.gang));
  Fighter.prototype.lookFor = function (B, dt) {
    if ((this.lookT -= dt) > 0 || typeof V.haul !== "function") return;
    this.lookT = 0.5 + 0.4 * this.rng();
    const now = nowS();
    for (let i = 0; i < FLOOR.length; i++) {
      const e = FLOOR[i], Bm = now - e.t < 0.4 && sameSide(this.a, e.a) ? bod(e.a) : null;
      if (!Bm || !Bm.pos || (e.by && e.by !== this && e.by.mate === e) || Math.hypot(Bm.pos.x - B.pos.x, Bm.pos.z - B.pos.z) > 4.2 || this.rng() > 0.55) continue;
      e.by = this; this.mate = e; this.mateT = 3; return;
    }
  };
  const satOn = (t) => { const L = V.mounts; if (L) for (let i = 0; i < L.length; i++) if (L[i].t === t) return true; return false; };
  Fighter.prototype.lift = function (B, dt) {
    const e = this.mate, Bm = bod(e.a), now = nowS();
    this.mateT -= dt;
    if (!Bm || !Bm.pos || !Bm.down() || now - e.t > 0.4 || this.mateT <= 0 || this.hitAt > this.clock - 0.5 || satOn(e.a)) { this.mate = null; return undefined; }
    const dx = Bm.pos.x - B.pos.x, dz = Bm.pos.z - B.pos.z, d = Math.hypot(dx, dz) || 1;
    B.face(Math.atan2(dx, dz), 0.25);
    if (d > 1.15) return this.rush(B, dx / d, dz / d, d - 0.95);
    if (V.haul(this.a, e.a, { rng: this.rng, friend: true, up: true })) this.mate = null;
    return null;
  };
  // enough: over to the friend who is still at it, and off him
  Fighter.prototype.pullOff = function (ring) {
    const F = this.friend, B = bod(this.a), Bf = F && F.inRing === ring ? bod(F.a) : null;
    if (!Bf || !Bf.pos || typeof V.haul !== "function") { this.role = "hang"; return null; }
    const dx = Bf.pos.x - B.pos.x, dz = Bf.pos.z - B.pos.z, d = Math.hypot(dx, dz) || 1;
    B.face(Math.atan2(dx, dz), 0.25);
    if (d > 1.2) return this.rush(B, dx / d, dz / d, d - 1.0);
    if (!V.haul(this.a, F.a, { rng: this.rng, friend: true })) return null;
    this.role = "hang"; F.role = "out"; F.outT = 5; F.calmT = 5; ring.actT = 2.5;
    const A = this.act; A.type = "tackle"; A.kind = "pull";
    return A;
  };
  /* THE MAN IN THE MIDDLE OF IT. Whom he turns to: the one with a blow on its
     way, the one who has just hit him, the nearest. */
  Fighter.prototype.pickFoe = function (dt, on, target, B) {
    this.turnT -= dt;
    const F0 = this.foe && this.foe.inRing === on ? this.foe : null;
    if (this.turnT > 0 && F0) return F0.a;
    this.turnT = 0.22 + 0.2 * this.rng();
    const p = B.pos, yaw = B.yaw();
    let best = null, bs = -1e9;
    for (let i = 0; i < on.m.length; i++) {
      const F = on.m[i], q = bod(F.a);
      if (!q || !q.pos || q.dead() || q.down()) continue;
      const dx = q.pos.x - p.x, dz = q.pos.z - p.z, d = Math.hypot(dx, dz) || 1, S = V.strikeOf ? V.strikeOf(F.a) : null;
      const ahead = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d;
      const s = 1.4 * Math.max(0, 2.6 - d) + (ahead < -0.1 && !(F.a === this.hitBy && this.clock - this.hitAt < 0.9) ? -2.4 : 0.25 * ahead) + (S && S.tgt === this.a && !S.landed ? 0.7 : 0) + (F.a === this.hitBy && this.clock - this.hitAt < 0.9 ? 0.9 : 0) +
        (F === F0 ? 0.35 : 0);
      if (s > bs) { bs = s; best = F; }
    }
    this.foe = best;
    return best ? best.a : target;
  };
  const _wh = { hit: false, c: null, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 }, _who = {};
  // something solid within a few steps on the side they are not, to put his back to
  Fighter.prototype.findWall = function (p, ax, az) {
    const W = this.wall, a0 = Math.atan2(ax, az);
    W.on = false;
    if (!CBZ.rayColliders) return;
    let bs = 1e9;
    for (let i = -3; i <= 3; i++) {
      const b = a0 + i * 0.42, dx = Math.sin(b), dz = Math.cos(b);
      _wh.hit = false;
      try { CBZ.rayColliders(p.x, (p.y || 0) + 1.1, p.z, dx, 0, dz, 4.5, _wh, _who); } catch (e) { return; }
      const s = _wh.t + 0.35 * Math.abs(i);
      if (!_wh.hit || _wh.t < 0.1 || s >= bs) continue;
      bs = s; W.on = true;
      const nl = Math.hypot(_wh.nx, _wh.nz);
      W.nx = nl > 0.5 ? -_wh.nx / nl : dx; W.nz = nl > 0.5 ? -_wh.nz / nl : dz;
      W.x = p.x + dx * _wh.t - W.nx * 0.44; W.z = p.z + dz * _wh.t - W.nz * 0.44;
    }
  };
  /* What he does about all of them at once. undefined: nothing special, he fights the one in front. */
  Fighter.prototype.beset = function (dt, on, B, c, o, mine) {
    const p = B.pos, L = on.m, W = this.wall, daze = c ? c.daze : 0;
    let near = 0, cx = 0, cz = 0;
    for (let i = 0; i < L.length; i++) {
      const q = bod(L[i].a);
      if (!q || !q.pos) continue;
      const dx = q.pos.x - p.x, dz = q.pos.z - p.z, d = Math.hypot(dx, dz) || 1;
      if (d < 1.75) near++;
      if (d < 4) { cx += dx / (d * d); cz += dz / (d * d); }
    }
    const cl = Math.hypot(cx, cz) || 1;
    this.near = near; this.awx = -cx / cl; this.awz = -cz / cl;
    this.heat = Math.max(0, this.heat - 0.32 * dt);
    this.wallT -= dt;
    if (this.wallT <= 0) { this.wallT = 0.9 + 0.5 * this.rng(); this.findWall(p, this.awx, this.awz); }
    const at = W.on && Math.hypot(W.x - p.x, W.z - p.z) < 0.6;
    on.wx = at ? W.nx : 0; on.wz = at ? W.nz : 0;
    if (this.hideT <= 0 && !mine && near > 0 && (this.heat > 0.45 + 0.7 * this.nerve || daze > 0.5) && this.rng() < 6 * dt) this.hideT = 0.6 + 1.1 * this.rng() + 0.8 * daze;
    if (this.hideT <= 0) return undefined;
    this.hideT -= dt; this.combo = null; this.state = "guard"; this.feintT = 0; this.defT = -1;
    if (typeof V.cover === "function") V.cover(this.a, 0.3);
    if (this.hideT <= 0) { this.heat *= 0.35; this.counterT = 0.5; }           // and out of it swinging
    this.stepCD -= dt;
    this.goal.on = true; this.goal.x = p.x; this.goal.z = p.z;
    if (this.stepCD > 0 || !o.perform) return null;
    this.stepCD = 0.32 + 0.3 * this.rng();
    return this.giveGround(B, at);
  };
  // back, toward the wall if there is one, away from the most of them if not
  Fighter.prototype.giveGround = function (B, at) {
    const W = this.wall, p = B.pos, A = this.act;
    if (at) return null;
    let x = this.awx, z = this.awz, d = 0.32;
    if (W.on) { x = W.x - p.x; z = W.z - p.z; const l = Math.hypot(x, z) || 1; x /= l; z /= l; d = Math.min(0.42, l); }
    else { const s = (this.rng() - 0.5) * 1.4; const c = Math.cos(s), k = Math.sin(s), x0 = x; x = x0 * c + z * k; z = z * c - x0 * k; }
    A.type = "step"; A.x = x; A.z = z; A.dir = -1; A.d = 0;
    V.step(this.a, x, z, d, 0.30);
    return A;
  };
  /* INSIDE A CLINCH: knees, short ones to the ribs, a forehead; and the thing
     it is for, which is putting the other man on the ground. The one who is
     winning goes for the trip; one who is losing and hurt shoves him off. */
  Fighter.prototype.tieTick = function (dt, T, target, o) {
    const a = this.a, first = T.a === a, foe = first ? T.b : T.a, B = bod(a), A = this.act;
    this._o = o; this.state = "guard"; this.combo = null;
    this.stam = Math.max(0, this.stam - dt * 0.035);
    if (B && B.ch) { B.ch.winded = clamp01(1 - this.stam * 1.25); B.ch.fightStance = true; }
    this.goal.on = true; this.goal.x = B.pos.x; this.goal.z = B.pos.z;
    if (T.phase !== "hold" || T.k < 0.9) return null;
    const adv = first ? T.adv : -T.adv;
    if (T.t > 0.8 && this.rng() < dt * (0.18 + 0.25 * T.t + 1.7 * Math.max(0, adv)) * (0.6 + 0.8 * this.aggr)) {
      if (V.takedown(a, foe, "trip")) { this.stam = Math.max(0, this.stam - 0.12); this.thrown++; A.type = "tackle"; A.kind = "trip"; return A; }
    }
    if (adv < -0.35 && T.t > 1 && this.rng() < dt * 0.55) { V.breakTie(a, true); this.stam = Math.max(0, this.stam - 0.08); A.type = "step"; A.kind = "break"; A.d = 0; return null; }
    if (V.strikeOf(a) || this.rng() > dt * (1.1 + 1.4 * this.aggr) * (0.4 + 0.6 * this.stam)) return null;
    const r = this.rng(), kind = r < 0.42 ? "knee" : r < 0.66 ? "body" : r < 0.86 ? "upper" : "headbutt";
    this.stam = Math.max(0, this.stam - (COST[kind] || 0.08)); this.thrown++; STATS.thrown++;
    const S = V.strike(a, foe, { kind, lunge: false, maxLunge: 0, onLand: this.landFn(o), onWhiff: this._whiff, onBlocked: this._block, rng: this.rng, power: 0.55 + 0.25 * this.skill });
    if (!S) return null;
    A.type = "strike"; A.kind = kind;
    return A;
  };
  // GRAB HIM? Close in and tired, hurt or simply that sort of man: he takes hold. From outside he
  // may go for the legs.
  Fighter.prototype.grab = function (dt, dist, Bt, daze) {
    if (typeof V.clinch !== "function" || this.weapon || Bt.isPlayer || !Bt.ch || bod(this.a).isPlayer) return false;
    const w = this.style === "brawler" ? 1 : this.style === "kicker" ? 0.25 : 0.45, g = this.grapple;
    if (dist < 1.25) return this.rng() < dt * g * (0.55 * w + 0.9 * daze + 0.35 * (1 - this.stam)) && !!V.clinch(this.a, this.target, { rng: this.rng });
    if (dist > 1.35 && dist < 2.2 && this.stam > 0.35 && this.rng() < dt * g * 0.38 * w * (0.5 + this.aggr)) {
      const tf = this.target._vfS, sk = tf ? tf.skill : 0.4;
      if (V.takedown(this.a, this.target, "shoot", { rng: this.rng, stuffed: this.rng() < 0.18 + 0.35 * sk - 0.2 * this.skill })) { this.stam -= 0.15; this.thrown++; return true; }
    }
    return false;
  };
  // the most imminent blow coming at me: from my man, or anybody else in
  // the ring round me
  const _tel2 = { kind: null, prog: 0, dur: 0, impactIn: 0, n: 0 };
  Fighter.prototype.threat = function (target, ring) {
    if (typeof V.telegraphOf !== "function") return null;
    let best = V.telegraphOf(target, this.tel);
    const mine = ringOf(this.a);
    if (mine && mine.m.length > 1) {
      const ap = bod(this.a).pos;
      for (let i = 0; i < mine.m.length; i++) {
        const F = mine.m[i];
        if (F.a === target) continue;
        const Bq = bod(F.a);
        if (!Bq || !Bq.pos || Math.hypot(Bq.pos.x - ap.x, Bq.pos.z - ap.z) > 1.8) continue;
        const t = V.telegraphOf(F.a, _tel2);
        if (t && (!best || t.impactIn < best.impactIn)) {
          this.tel.kind = t.kind; this.tel.prog = t.prog; this.tel.dur = t.dur; this.tel.impactIn = t.impactIn; this.tel.n = t.n + 100000 * (i + 1);
          best = this.tel;
        }
      }
    }
    void ring;
    return best;
  };
  Fighter.prototype.feint = function (o, target) {
    if (typeof V.strike !== "function") return null;
    const S = V.strike(this.a, target, { kind: "jab", lunge: false, rng: this.rng });
    if (!S) return null;
    this.feintT = 0.06 + this.rng() * 0.05;
    this.stam = Math.max(0, this.stam - 0.02);
    const A = this.act; A.type = "feint"; A.kind = "jab";
    return A;
  };
  // the man it landed on remembers who, and how it is adding up
  function felt(by, res) {
    const F = res.target && res.target._vfS;
    if (!F) return;
    F.heat = Math.min(3, F.heat + (res.blocked ? 0.25 : 0.45 + 0.6 * (res.force || 0.5)));
    if (res.kind === "stab" && !res.blocked) {                    // he has been stabbed: he gets away from it, and holds it
      F.stuckT = 3.5 + 3 * F.rng(); F.dareT = 0;
      const ch = bod(F.a).ch;
      if (ch) { ch.clutchZ = "hole"; ch.clutchT = F.stuckT; ch.clutchW = 0.95; }
    }
    F.hitBy = by; F.hitAt = F.clock;
  }
  Fighter.prototype.landFn = function (o) {
    const self = this;
    if (!this._land || this._landO !== o) {
      this._landO = o;
      this._land = function (res) { felt(self.a, res); self.landed++; STATS.landed++; if (res.blocked) STATS.blocked++; if (res.ko) STATS.kos++; if (o && o.onLand) o.onLand(res); };
      this._whiff = function (res) { self.whiffs++; self.stam = Math.max(0, self.stam - 0.03); if (o && o.onWhiff) o.onWhiff(res); };
      this._block = function (res) { felt(self.a, res); self.blocked++; STATS.blocked++; if (o && o.onBlocked) o.onBlocked(res); else if (o && o.onLand && !res.shield) o.onLand(res); };
    }
    return this._land;
  };
  Fighter.prototype.strikeAct = function (kind, o, target) {
    const A = this.act;
    A.type = "strike"; A.kind = kind; A.arm = null;
    this.log[this.logN++ % this.log.length] = this.clock;
    this.stam = Math.max(0, this.stam - (COST[kind] || 0.09));
    this.thrown++; STATS.thrown++;
    return this.perform(o, target);
  };
  Fighter.prototype.footwork = function (dt, dist, ux, uz, want, o, target, ring) {
    const a = this.a, B = bod(a), Bt = bod(target);
    // where I want to stand: my slot round him at the range I want
    const r = ring || this.inRing;
    let gx, gz;
    const tp = Bt.pos, ap = B.pos;
    const inCrowd = r && r.m.length > 1;
    want += this.lean;
    if (this.near > 0 && ringOf(a)) {
      // more than one of them: back to the wall, or away from the most of them
      const W = this.wall;
      if (W.on) { gx = W.x; gz = W.z; } else { gx = ap.x + this.awx * 0.7; gz = ap.z + this.awz * 0.7; }
    } else if (inCrowd) {
      // round him, not through him: a quarter turn at a time, at the range his part in it has
      const role = this.role, at = Math.atan2(-ux, -uz), e = wrap(this.brg - at), b = at + (e > 0.8 ? 0.8 : e < -0.8 ? -0.8 : e);
      const R = role === "hang" ? R_HANG + 0.8 * this.far : role === "in" ? (Math.abs(e) > 1.2 ? Math.max(want, 1.5) : want) : Math.max(want, R_OUT + 0.5 * this.far);
      gx = tp.x + Math.sin(b) * R; gz = tp.z + Math.cos(b) * R;
      want = R;
    } else {
      // CUT HIM OFF: a man backing away is met where he is going
      const tv = Math.hypot(this.tvx, this.tvz);
      const away = tv > 0.6 && (this.tvx * ux + this.tvz * uz) > 0.4 * tv;
      const lead = away ? 0.6 : 0;
      gx = tp.x + this.tvx * lead - ux * want; gz = tp.z + this.tvz * lead - uz * want;
    }
    if (a._gnpOn) { this.goal.on = true; this.goal.x = ap.x; this.goal.z = ap.z; return null; }     // he is ON him: no steps (one a second walked him off his own mount)
    this.goal.on = true; this.goal.x = gx; this.goal.z = gz;
    this.stepCD -= dt;
    if (this.stepCD > 0) return null;
    const A = this.act;
    const c = condOf(a);
    const hurt = (c && c.daze > 0.45) || this.stam < 0.25;
    const ex = gx - ap.x, ez = gz - ap.z, el = Math.hypot(ex, ez);
    if (hurt && !inCrowd && dist < want + 0.3) {
      // hurt: out of his range, and off his line
      const s = this.rng() < 0.5 ? 1 : -1;
      A.type = "step"; A.x = -ux * 0.8 + uz * s * 0.6; A.z = -uz * 0.8 - ux * s * 0.6; A.dir = -1;
      if (this.rng() < 0.5) this.coverT = 0.5;
    } else if (dist < want - 0.25) { A.type = "step"; A.x = -ux; A.z = -uz; A.dir = -1; A.d = Math.min(0.45, want - dist + 0.05); }   // inside his range: back out to it
    else if (el > 0.25 && el < 3.5) { A.type = "step"; A.x = ex / el; A.z = ez / el; A.dir = (ex * ux + ez * uz) / el > 0.3 ? 1 : 0; A.d = Math.min(0.5, Math.max(0.28, el * 0.6)); }
    else if (el >= 3.5) { A.type = "walk"; A.x = ex / el; A.z = ez / el; A.dir = 1; this.stepCD = 0.2; return A; }
    else if (this.rng() < (Bt.down() ? 0.6 : 0.3)) { const s = this.rng() < (this.far > 0.5 ? 0.75 : 0.25) ? 1 : -1; A.type = "step"; A.x = uz * s; A.z = -ux * s; A.dir = 0; }   // circle, mostly his own way round
    else return null;
    this.stepCD = (0.40 + this.rng() * 0.35) * (1.25 - 0.4 * this.skill) * (el > 0.9 ? 0.7 : 1);
    return this.perform(o, target);
  };
  Fighter.prototype.perform = function (o, target) {
    const A = this.act;
    if (!o.perform || !A.type) return A.type ? A : null;
    if (A.type === "strike") {
      // SKILL IS IN THE BLOW: a trained man's hand goes where he sends it,
      // turns the hips over (more of him arrives) and is quicker there and
      // back; a rocked or gassed one sprays and pushes
      const c = condOf(this.a), daze = c ? c.daze : 0;
      const so = this._so || (this._so = { kind: null, arm: undefined, weapon: null, onLand: null, onWhiff: null, onBlocked: null, rng: null, maxLunge: 0.35, aimErr: 0, power: undefined, speed: 1 });
      so.kind = A.kind; so.arm = A.arm || undefined; so.weapon = this.weapon || null;
      so.onLand = this.landFn(o); so.onWhiff = this._whiff; so.onBlocked = this._block; so.rng = this.rng;
      so.aimErr = (0.16 - 0.13 * this.skill) * (1 + 1.2 * daze + 0.5 * (1 - this.stam));
      so.power = clamp01((typeof V.powerOf === "function" ? V.powerOf(A.kind) : 0.7) * (0.70 + 0.45 * this.skill));
      so.speed = (0.88 + 0.2 * this.skill) * (1 - 0.12 * daze);
      // a hook is thrown from a step inside jabbing range, and a kick from
      // outside it: both step in further than a straight does
      const k = A.kind;
      so.maxLunge = k === "hook" || k === "body" || k === "kick" || k === "roundKick" || k === "lowKick" ? 0.5 : 0.35;
      const S = V.strike(this.a, target, so);
      if (!S) { this.ci = Math.max(0, this.ci - 1); return null; }
    } else if (A.type === "block") V.block(this.a, A.kind === "cover" ? 0.75 : 0.45);
    else if (A.type === "slip") V.slip(this.a, A.dir, A.kind === "pull" ? "pull" : A.kind === "duck" ? "duck" : "slip");
    else if (A.type === "step") { V.step(this.a, A.x, A.z, A.d > 0 ? A.d : A.dir < 0 ? 0.32 : 0.28); A.d = 0; }
    return A;
  };
  V.fighter = M.fighter = function (a, o) {
    if (!a) return null;
    return a._vfS || (a._vfS = new Fighter(a, o));
  };

  /* ============================================================
     THE BOUT — the fighter as combat_iq's IQ.melee
     IQ.melee(a, tgt, dt, opts) hands the exchange here when both bodies
     have a rig. The fighter throws real strikes. Two contracts:
       opts.onLand given: the caller's damage runs in it (city peds), the
         return is the fighter's action ("strike", "step", "guard"...).
       no onLand (NPC War): the return is "swing" on the call after a blow
         LANDED, and IQ.lastBlow(a) is what it did ({zone, dmgMul, force,
         power, kind, ko}), so the page's own hurt runs once per real hit.
     Movement: a.target gets the fighter's goal (his slot, his range, or
     the way out when he runs), the way every page already steers.
     ============================================================ */
  M.can = function (a, t) {
    if (typeof V.strike !== "function" || !MPf() || !a || !t) return false;
    const Ba = bod(a), Bt = bod(t);
    return !!(Ba && Ba.ch && Ba.ch.parts && Bt && (Bt.ch || Bt.pos));
  };
  M.bout = function (a, tgt, dt, o) {
    o = o || {};
    const F = V.fighter(a, { skill: o.skill, aggression: o.aggression != null ? o.aggression : a.aggr, seed: o.seed, grapple: o.grapple });
    let bo = a._mBoutO;
    if (!bo) {
      bo = a._mBoutO = { perform: true, quit: true, onLand: null, user: null, last: { target: null, zone: null, dmgMul: 1, force: 0, power: 0, kind: null, ko: false, blocked: false, n: 0 } };
      bo.onLand = function (res) {
        const L = bo.last;
        L.target = res.target; L.zone = res.zone; L.dmgMul = res.dmgMul; L.force = res.force; L.power = res.power; L.kind = res.kind; L.ko = !!res.ko; L.blocked = !!res.blocked; L.n++;
        // "swing" is a blow that LANDED: one taken on the forearms is not a hit
        if (bo.user) bo.user(res); else if (!res.blocked) a._mHit = true;
      };
    }
    bo.user = o.onLand || null;
    // giving up is opt-in: a page with its own morale (NPC War routs whole
    // armies through CBZ.brain) keeps that decision; the street opts in
    bo.quit = !!o.quit; bo.mercy = !!o.mercy;
    bo.weapon = o.weapon !== undefined ? o.weapon : null;
    const act = F.tick(dt, tgt, bo);
    const B = bod(a);
    if (a.target && B && B.pos) {
      if (B.down()) a.target.set(B.pos.x, a.target.y || 0, B.pos.z);
      else if (F.goal.on) a.target.set(F.goal.x, a.target.y || 0, F.goal.z);
      else a.target.set(B.pos.x, a.target.y || 0, B.pos.z);
    }
    if (a._mHit) { a._mHit = false; return "swing"; }
    if (F.quit) return F.quit;
    return act ? act.type : (F.state === "combo" ? "windup" : "guard");
  };
  M.lastBlow = function (a) { return a && a._mBoutO ? a._mBoutO.last : null; };

  /* ============================================================
     THE PLAYER — one button and the stick
     ============================================================ */
  const TAP_SEQ = ["jab", "cross", "hook", "body"];
  const CLOSE_SEQ = ["upper", "hook", "knee", "elbow"];
  const HOLD_GUARD = 0.16;     // s held before the hands come up
  const HOLD_POWER = 0.30;     // s held for the release to be a power shot
  const POWER_MAX = 2.2;       // s: a guard held longer is just a guard (release drops it)
  /* M.pick(c) -> { verb: "strike"|"tackle"|"ground", kind, heavy, arm, lunge }
     c = { mode: "tap"|"power", fwd, side, back (0..1 each, side -1..1),
           sprint, dist (centre to centre to the man in front, 99 = none),
           down (the man in front is on the floor), weapon {kind, blade},
           cuffed, n (how many quick strikes in this run) } */
  const _pk = { verb: "strike", kind: "jab", heavy: false, arm: null, lunge: null };
  const BUTT_D = 1.0;          // m centre to centre: inside this a cuffed man headbutts
  M.BUTT_D = BUTT_D;
  const SHIELD_SEQ = ["shieldFace", "shieldEdge", "shieldSweep"];
  const shielded = (a) => !!(CBZ.riotShield && CBZ.riotShield.held(a));
  M.pick = function (c) {
    const P = _pk;
    P.verb = "strike"; P.heavy = false; P.arm = null; P.lunge = null; P.shield = false;
    const power = c.mode === "power";
    // hands behind the back: a man chest to chest gets the forehead, further
    // out the foot is all there is
    if (c.cuffed) { P.kind = (c.dist != null ? c.dist : 99) < BUTT_D ? "headbutt" : "kick"; P.heavy = P.kind === "headbutt"; return P; }
    /* A RIOT SHIELD ON HIS ARM: the button is the bash. Its face, its upper edge, swept back, and round again; at a run
       the charge; its lower edge on a man on the ground; let go after a hold, its face with everything behind it. */
    const armed = c.shield && !c.down && !c.sprint && !power && (c.n || 1) % 3 ? weaponClass(c.weapon) : null;        // (a bat or a knife in the other hand: two of that, then the shield)
    if (c.shield && !(c.back > 0.5) && armed !== "bat" && armed !== "knife") {
      P.shield = true; P.lunge = 1; P.heavy = power;
      P.kind = c.down ? "shieldDrop" : c.sprint && c.fwd > 0.5 ? "shieldCharge" : power ? "shieldFace" : SHIELD_SEQ[Math.max(0, (c.n || 1) - 1) % 3];
      if (c.down || P.kind === "shieldCharge") P.heavy = true;
      return P;
    }
    // a man on the floor: the mount and its blows, or, with the stick pulled
    // back (the kick's direction standing, too), the boot from your feet:
    // a soccer kick on the tap, the stomp on the power release
    if (c.down) {
      P.verb = "ground"; P.heavy = power;
      P.kind = c.back > 0.5 ? (power ? "stomp" : "soccer") : power ? "gnpElbow" : "gnp";
      return P;
    }
    const fwd = c.fwd > 0.5, back = c.back > 0.5, side = Math.abs(c.side || 0) > 0.5 ? (c.side > 0 ? 1 : -1) : 0;
    const dist = c.dist != null ? c.dist : 99;
    const wc = weaponClass(c.weapon);
    if (wc === "bat") { P.kind = back ? "kick" : "bat"; P.heavy = power || fwd; return P; }
    if (wc === "knife") { P.kind = fwd || power ? "stab" : back ? "kick" : "slash"; P.heavy = power; return P; }
    if (wc === "rifle") { P.kind = back ? "kick" : "butt"; P.heavy = power; return P; }
    const close = dist < 0.85;
    if (!power) {
      if (c.sprint && fwd && dist > 1.4 && dist < 3.4) { P.verb = "tackle"; P.kind = "tackle"; return P; }
      if (fwd && !close) { P.kind = "cross"; P.lunge = 1.0; return P; }
      if (side) { P.kind = "hook"; P.arm = side > 0 ? "l" : "r"; return P; }
      if (back) { P.kind = "kick"; return P; }
      const n = Math.max(0, (c.n || 1) - 1);
      P.kind = close ? CLOSE_SEQ[n % CLOSE_SEQ.length] : TAP_SEQ[n % TAP_SEQ.length];
      return P;
    }
    P.heavy = true;
    if (close) P.kind = "upper";
    else if (fwd) { P.kind = "overhand"; P.lunge = 1.0; }
    else if (side) { P.kind = "body"; P.arm = side > 0 ? "l" : "r"; }
    else if (back) P.kind = "roundKick";
    else P.kind = "cross";
    return P;
  };

  // what the player's stick says, in HIS frame (forward = where he faces)
  const _mv = { fwd: 0, side: 0, back: 0, sprint: false };
  M.playerMove = function () {
    const k = CBZ.keys || {};
    _mv.fwd = k["w"] ? 1 : 0; _mv.back = k["s"] ? 1 : 0;
    _mv.side = (k["d"] ? 1 : 0) - (k["a"] ? 1 : 0);
    _mv.sprint = !!k["shift"] || !!(CBZ.player && CBZ.player.sprint);
    return _mv;
  };

  /* M.trigger(down) — the attack button, from the mouse or the touch FIRE
     button. The game plugs in once with M.adapt(mode, adapter):
       adapter.ready()          -> can the player fight right now (no gun out,
                                   not in a car, not held...)
       adapter.context(c)       -> fills c.dist / c.down / c.weapon / c.cuffed
       adapter.strike(spec, c)  -> throws it through the game's own damage;
                                   true if it went
       adapter.guard(on)        -> (optional) the game's own guard bookkeeping
     The press throws at once (no waiting to see if it is a tap); holding it
     past HOLD_GUARD raises the guard; letting go of a hold throws the power
     shot. The guard is the rig's (V.block), so every blow that meets it from
     the front is blocked on the forearms, and one raised just before a blow
     is a parry. */
  const PC = { down: false, at: 0, guard: false, n: 0, lastT: -9, mode: null, ad: null };
  const ADAPT = {};
  M.adapt = function (mode, ad) { ADAPT[mode] = ad; };
  function adapterNow() {
    const m = CBZ.game && CBZ.game.mode;
    return ADAPT[m] || ADAPT["*"] || null;
  }
  const _ctx = { mode: "tap", fwd: 0, side: 0, back: 0, sprint: false, dist: 99, down: false, weapon: null, cuffed: false, n: 1 };
  function ctxNow(ad, mode) {
    const mv = M.playerMove();
    const c = _ctx;
    c.mode = mode; c.fwd = mv.fwd; c.side = mv.side; c.back = mv.back; c.sprint = mv.sprint;
    c.dist = 99; c.down = false; c.weapon = null; c.cuffed = false; c.shield = shielded(CBZ.player);
    c.n = PC.n;
    if (ad && ad.context) { try { ad.context(c); } catch (e) { /* the game's own */ } }
    return c;
  }
  function wallS() { return (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000; }
  /* WALKED IN CUFFS, THE BUTTON IS THE BACK OF YOUR HEAD. The man holding
     you is right behind you (CBZ.verbs.headbuttHold); the game's adapter
     lands it as it lands any blow on an officer (adapter.landButt(res)).
     Called from the trigger here (touch FIRE, the pad) and from verbs.js's
     click while held (the mouse). true = thrown (the press is spent). */
  let buttAt = -9;
  M.butt = function () {
    const V = CBZ.verbs, C = CBZ.cuffedPlayer;
    if (!V || !V.headbuttHold || !V.playerActor || !(C && C.on())) return false;
    const g = CBZ.game;
    if (!g || g.state !== "playing" || (CBZ.player && CBZ.player.dead)) return false;
    const ad = adapterNow();
    if (!ad || !ad.landButt) return false;
    const t = wallS();
    if (t - buttAt < 0.9) return !!(V.playerHeld && V.playerHeld());   // one at a time: the last is still coming back
    const S = V.headbuttHold(V.playerActor(), { onLand: function (res) { ad.landButt(res); } });
    if (!S) return false;
    buttAt = t;
    return true;
  };
  /* THE BASH WITH A PISTOL IN THE OTHER HAND: the fire button is the pistol's, so this has its own (systems/shieldhand.js). */
  M.bash = function () {
    const ad = ADAPT[CBZ.game && CBZ.game.mode] || ADAPT["*"], t = wallS();
    if (!ad || !shielded(CBZ.player) || CBZ.game.state !== "playing" || CBZ.player.dead || CBZ.player.driving) return false;
    PC.n = t - PC.lastT < 1.2 ? PC.n + 1 : 1; PC.lastT = t; const c = ctxNow(ad, "tap"); c.back = 0; let ok = false;
    try { ok = !!ad.strike(M.pick(c), c); } catch (e) { ok = false; } if (!ok) PC.n = Math.max(0, PC.n - 1); return ok;
  };
  M.trigger = function (down) {
    if (down && M.butt()) return true;
    const ad = adapterNow();
    if (!ad || (ad.ready && !ad.ready())) { PC.down = false; if (PC.guard) setGuard(ad, false); return false; }
    const t = wallS();
    if (down) {
      if (PC.down) return true;
      PC.down = true; PC.at = t; PC.ad = ad;
      PC.n = t - PC.lastT < 1.0 ? PC.n + 1 : 1;
      PC.lastT = t;
      const c = ctxNow(ad, "tap");
      const spec = M.pick(c);
      let ok = false;
      try { ok = !!ad.strike(spec, c); } catch (e) { ok = false; }
      if (!ok) PC.n = Math.max(0, PC.n - 1);
      return ok;
    }
    if (!PC.down) return false;
    PC.down = false;
    const held = t - PC.at;
    if (PC.guard) setGuard(ad, false);
    if (held >= HOLD_POWER && held <= POWER_MAX) {
      PC.n = 0;
      const c = ctxNow(ad, "power");
      const spec = M.pick(c);
      try { return !!ad.strike(spec, c); } catch (e) { return false; }
    }
    return false;
  };
  function setGuard(ad, on) {
    PC.guard = on;
    if (ad && ad.guard) { try { ad.guard(on); } catch (e) { /* the game's own */ } }
  }
  M.holding = function () { return PC.down; };
  M.guarding = function () { return PC.guard; };
  // the held button raises the guard and keeps it up
  function playerTick() {
    if (!PC.down) return;
    const ad = PC.ad;
    if (!ad || (ad.ready && !ad.ready())) { PC.down = false; if (PC.guard) setGuard(ad, false); return; }
    const held = wallS() - PC.at;
    if (held < HOLD_GUARD) return;
    // the strike thrown on the press runs out first; then the hands come up
    const pa = typeof V.playerActor === "function" ? V.playerActor() : null;
    if (pa && typeof V.strikeOf === "function" && V.strikeOf(pa)) return;
    if (!PC.guard) setGuard(ad, true);
    if (pa && typeof V.block === "function") V.block(pa, 0.14);
  }
  if (CBZ.onUpdate) CBZ.onUpdate(11.5, playerTick);

  /* ============================================================
     M.drive(actor, input, o) — the same grammar for a page that owns its
     own actors and its own input (NPC War's possessed man):
       input = { attack: bool (held this frame), fwd, side, back, sprint }
       o = { candidates(out), onLand(res), onBlocked(res), weapon, dt }
     Call it every frame for the possessed fists man. Returns the spec it
     threw (or null). The strikes are the AI's strikes (V.strike), aimed at
     whoever is in front of him, landing where the fist meets them.
     ============================================================ */
  M.drive = function (actor, input, o) {
    o = o || {};
    const B = bod(actor);
    if (!B || !B.pos || B.dead() || B.down() || typeof V.strike !== "function") return null;
    let st = actor._mDrv;
    if (!st) st = actor._mDrv = { down: false, at: 0, n: 0, lastT: -9, guard: false, t: 0, c: { mode: "tap", fwd: 0, side: 0, back: 0, sprint: false, dist: 99, down: false, weapon: null, cuffed: false, n: 1 } };
    st.t += o.dt != null ? o.dt : 1 / 60;
    const press = !!input.attack;
    let threw = null;
    const fill = function (mode) {
      const c = st.c;
      c.mode = mode; c.fwd = input.fwd || 0; c.side = input.side || 0; c.back = input.back || 0; c.sprint = !!input.sprint;
      c.weapon = o.weapon || null; c.cuffed = false; c.n = st.n; c.shield = shielded(actor);
      const f = frontOf(actor, B, o.candidates);
      c.dist = f ? f.d : 99; c.down = !!(f && f.down); c.who = f ? f.a : null;
      return c;
    };
    const go = function (spec, c) {
      if (spec.verb === "ground") {
        if (!c.who) return null;
        if ((spec.kind === "stomp" || spec.kind === "soccer") && typeof V.groundKick === "function" &&
            V.groundKick(actor, c.who, { kind: spec.kind, heavy: spec.kind === "stomp", onLand: o.onLand })) return spec;
        if (typeof V.groundStrike !== "function") return null;
        return V.groundStrike(actor, c.who, { onLand: o.onLand, heavy: spec.heavy, weapon: o.weapon || null }) ? spec : null;
      }
      if (spec.verb === "tackle") return c.who && typeof V.tackle === "function" && V.tackle(actor, c.who, {}) ? spec : null;
      const S = V.strike(actor, null, { kind: spec.kind, heavy: spec.heavy, arm: spec.arm || undefined, weapon: o.weapon || null,
        candidates: o.candidates, maxLunge: spec.lunge != null ? 0.45 + 0.3 * spec.lunge : 0.45,
        onLand: driveLand(o), onBlocked: o.onBlocked || null });
      return S ? spec : null;
    };
    if (press && !st.down) {
      st.down = true; st.at = st.t;
      st.n = st.t - st.lastT < 1.0 ? st.n + 1 : 1; st.lastT = st.t;
      const c = fill("tap");
      threw = go(M.pick(c), c);
    } else if (press && st.down) {
      if (st.t - st.at >= HOLD_GUARD && !V.strikeOf(actor)) { st.guard = true; V.block(actor, 0.14); }
    } else if (!press && st.down) {
      st.down = false; st.guard = false;
      const held = st.t - st.at;
      if (held >= HOLD_POWER && held <= POWER_MAX) { st.n = 0; const c = fill("power"); threw = go(M.pick(c), c); }
    }
    const ch = B.ch;
    if (ch) ch.fightStance = true;
    return threw;
  };
  M.driveGuarding = function (actor) { return !!(actor && actor._mDrv && actor._mDrv.guard); };
  function driveLand(o) {
    if (o._mDL) return o._mDL;
    o._mDL = function (res) {
      // the hit is FELT: the thud and the lens kick, every landed blow
      if (CBZ.sfx) { try { CBZ.sfx(res.weapon && res.weapon.blade ? "hit" : "punch"); } catch (e) { /* no audio */ } }
      if (CBZ.shake) CBZ.shake(res.blocked ? 0.12 : 0.16 + 0.42 * Math.min(1, res.force || res.power || 0.5));
      if (typeof V.hitstop === "function") V.hitstop(res.attacker, res.target, res.blocked ? 0.035 : 0.05 + 0.06 * Math.min(1, res.force || 0.5), true);
      if (o.onLand) o.onLand(res);
    };
    return o._mDL;
  }
  const _cand = [];
  const _front = { a: null, d: 99, down: false };
  function frontOf(actor, B, candidates) {
    _front.a = null; _front.d = 99; _front.down = false;
    if (!candidates) return null;
    _cand.length = 0;
    try { candidates(_cand); } catch (e) { _cand.length = 0; }
    const yaw = B.yaw(), fx = Math.sin(yaw), fz = Math.cos(yaw), p = B.pos;
    let bs = 1e9;
    for (let i = 0; i < _cand.length; i++) {
      const q = _cand[i];
      if (!q || q === actor) continue;
      const Bq = bod(q);
      if (!Bq || !Bq.pos || Bq.dead()) continue;
      const dx = Bq.pos.x - p.x, dz = Bq.pos.z - p.z, d = Math.hypot(dx, dz);
      if (d > 3.6 || d < 0.05) continue;
      const dot = (dx * fx + dz * fz) / d;
      if (dot < 0.5) continue;
      const s = d - dot;
      if (s < bs) { bs = s; _front.a = q; _front.d = d; _front.down = Bq.down(); }
    }
    _cand.length = 0;
    return _front.a ? _front : null;
  }
  M.frontOf = function (actor, candidates) { const B = bod(actor); return B && B.pos ? frontOf(actor, B, candidates) : null; };
})();
