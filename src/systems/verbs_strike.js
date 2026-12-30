/* ============================================================
   systems/verbs_strike.js — CBZ.verbs.strike and friends: HOW a blow lands.

   Before this there were eight melee resolvers, each with its own reach and
   cone numbers (3.1/0.25, 2.85/0.34, 1.89/0.3, 1.85, 2.5/0.5...), a hit
   decided at click time or on a timer, no hit location, nothing that knew a
   wall was between two men, and a knockdown that was a group toppled into the
   floor. This is the one place a person hits a person:

     · A blow is a SWING on the attacker's rig (entities/meleeposes.js poses
       it from the ground up). It lands on the frame the attacker's actual fist
       (hand socket), elbow, forehead, foot, shin or knee reaches a ZONE of the
       target's live rig — jaw, head, liver, belly/chest, thighs — measured
       after both rigs are posed (the pass runs at order 86, after every
       animChar caller: player 10, npcs 22, bots 23, peds 34-35.4, police
       35/40, arena 55). A man who stepped out of range is a whiff. Nothing
       lands through a wall (CBZ.segmentHitsCollider / clearLineOfFire).
     · The aim is the target zone's point, tracked through the wind-up and
       COMMITTED at the start of the drive: a slip after that moves the head
       off the line and the fist goes past it.
     · Range is the rig's own: straights and hooks land to ~1.3 m centre to
       centre for two adults, an uppercut only inside ~0.8 m, a knee in the
       clinch. A strike thrown from further out takes a real STEP IN first
       (a lunge; footwork on ch.footStep, the root moves on the same curve).
     · WHERE it lands decides what it does (res below): the jaw is where
       knockouts live, the head snaps along the punch line, a body shot folds
       him, the liver drops him to a knee a beat later, a leg kick buckles.
       A high guard stops head shots from the front (the forearms take it and
       give; the attacker's arm bounces back); body shots go under it.
     · The caller's onLand(res) applies HP and the game's consequences and may
       overrule the reaction (res.reaction = "dead" | "knockdown" | "none" | ...;
       whether the skin split is vitals.js's call). Then the reaction plays, both rigs
       freeze together for the hitstop, and the player's lens shakes only if
       the player is in it.

   API (CBZ.verbs.*):
     strike(att, tgt|null, opts) -> St | null
       opts.kind  "jab" "cross" "hook" "upper" "body" "bodyStraight" "overhand"
                  "elbow" "headbutt" "stab" "knee" "kick" "roundKick" "lowKick"
                  "shove" (→ verbs.shove when CORE's session exists)
       opts.arm "l"|"r", opts.power 0..1, opts.heavy, opts.weapon {kind, mass, blade}
       opts.candidates(out) — who the swing may hit when tgt is null
       opts.onLand(res), opts.onWhiff(res), opts.onBlocked(res)
       opts.onBeat(St) — resolve it yourself on the blow's impact beat instead of
                  by contact (an animal, a remote player, a man on the ground)
       opts.lunge (default true), opts.maxLunge (m), opts.snap (face blend),
       opts.rng () => 0..1
       res = { landed, blocked, slipped, zone, dmgMul, reaction, point, dir:{x,z},
               power, kind, target, attacker, heavy, weapon, stagger, blood }
       (res is reused per strike: read it inside the callback)
     kick(att, tgt, opts) — strike with the leg ("kick" | "roundKick" | "lowKick" | "knee")
     guard(a, on) · block(a, dur) · slip(a, dir, kind) · react(t, o)
     knockdown(t, {dir, dur, ko, variant, side, noKo}) · getUp(t) · hitstop(att, tgt, secs)
     shot(t, {point, dir, fromX, fromZ, cal, wkey, dist, share, head, power}) -> bool
                — a round that hit a LIVING man (see SHOT below); false = no
                  rig to react with, the caller falls back to CBZ.body.hit
     step(a, dx, dz, dist) — a footwork step with root motion
     condition(a) -> { daze, wind, legs, gst, openT, downs, chin } (see CONDITION)
     telegraphOf(t) -> what his rig is throwing now, or null
     strikeOf(a) · cancelStrike(a) · reachOf(kind, a) · powerOf(kind)
     res also carries: force (how much arrived), counter (he walked into it),
       blind (he never saw it), parried, guardBroken, ko (a knockout)
     opts.aimErr (m): how far off the line an untrained hand throws
     opts.weapon {kind: bat|pipe|club|baton|knife|shank|rifle, len, force,
       blade}: the striking point rides out along the forearm by len
     THE FIGHTER (V.fighter) and the one control grammar live in
     systems/melee.js (CBZ.melee): who throws what. This file is how it lands.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const V = CBZ.verbs = CBZ.verbs || {};
  const MPf = () => CBZ.meleePoses || null;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const TAU = Math.PI * 2;
  function lerpAngle(a, b, t) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return a + d * t; }

  /* ---- the actor adapter: CORE's (systems/verbs.js) when it is loaded, a
     small private one otherwise (studio pages, headless checks). ---- */
  function isPlayer(a) {
    if (typeof V.isPlayer === "function") return V.isPlayer(a);
    return !!a && (a.isPlayer === true || a === CBZ.player);
  }
  function bod(a) {
    if (!a) return null;
    if (typeof V.body === "function") { const B = V.body(a); if (B) return B; }
    let B = a._vbS;
    if (B) return B;
    B = a._vbS = {
      a,
      get isPlayer() { return isPlayer(a); },
      get ch() { return isPlayer(a) ? (CBZ.playerChar || null) : ((a.char && a.char.parts) ? a.char : (a.ch && a.ch.parts) ? a.ch : null); },
      get pos() { return isPlayer(a) ? CBZ.player.pos : (a.pos || (a.group && a.group.position) || null); },
      yaw() { const ch = this.ch; return ch && ch.group ? ch.group.rotation.y : (a.group ? a.group.rotation.y : 0); },
      face(y, k) { const ch = this.ch; if (ch && ch.group) ch.group.rotation.y = k >= 1 ? y : lerpAngle(ch.group.rotation.y, y, k); },
      dead() { return isPlayer(a) ? !!(CBZ.player && CBZ.player.dead) : !!a.dead; },
      down() {
        const o = isPlayer(a) ? CBZ.player : a, p = o && o._phys;
        if (p && (p.down > 0 || p.air)) return true;
        if (!isPlayer(a) && a.ko > 0) return true;
        const ch = this.ch;
        return !!(ch && (ch.koPose || (ch.fall && ch.fall.on && ch.fall.phase !== "getup")));
      },
    };
    return B;
  }
  function scaleOf(ch) { const hs = ch && ch.group && ch.group.userData && ch.group.userData.humanScale; return hs > 0 ? hs : 0.7; }
  function moveBy(B, dx, dz) {
    const p = B.pos;
    if (!p || (!dx && !dz)) return;
    // THE ONE MOVER (systems/bodymove.js): the stagger step is swept, so a
    // blow never knocks a man through the wall or the shut door behind him
    const bx = p.x, bz = p.z;
    if (CBZ.bodyMove) {
      _sO.clearRadius = B.isPlayer ? ((CBZ.player && CBZ.player.radius) || 0.45) : 0.42;
      _sO.posture = B.down() ? "down" : "stand";
      CBZ.bodyMove(p, dx, 0, dz, _sO);
    } else { p.x += dx; p.z += dz; }
    const mx = p.x - bx, mz = p.z - bz;
    const ch = B.ch;
    if (ch && ch.group && ch.group.position !== p) { ch.group.position.x += mx; ch.group.position.z += mz; }
    const g = B.a && B.a.group;
    if (g && g.position !== p && (!ch || g !== ch.group)) { g.position.x += mx; g.position.z += mz; }
  }
  const _sO = { posture: "stand", radius: 0.3, clearRadius: 0.42, out: { hit: false, nx: 0, nz: 0, c: null, pushed: false, landed: false, y: 0, floor: 0 } };

  /* ---- the blow table: natural reach (m, centre to centre, two adults with
     no step), power, and the stagger step a clean one forces ---- */
  /* (2026-11-23) THE HOOKS CAME IN, THE KICKS WENT OUT. A hook keeps its
     elbow near a right angle now (meleeposes KIND ext), so the fist is 0.55 m
     from the shoulder, not 0.65: thrown from the old 1.30 it would stop short
     of him. The kicks were the other way: a leg is 0.87 m and the hips come
     over the standing foot, but the table had a man step in to 0.83-0.87 m to
     kick, closer than he punches, so every kick landed half folded with the
     knee still bent 90 degrees. They are thrown from where a leg reaches:
     front 1.15 (the foot can meet his belly out to 1.32, or 1.16 from a
     square stand with no stance under it), round 1.02, low 1.08.
     (Same day, after the first capture: still folded. At 1.06 m the foot is
     sent to a belly 0.99 rig units from the hip of a 1.25 leg, a knee bent
     62 degrees; main's kicks read as kicks because they met him near 1.2 m.
     Now front 1.28, round 1.15, low 1.15: the leg is all but straight when
     it lands. And a strike has a NEAR limit as well as a far one: see RANGE
     in V.strike.)
     (11-24: the front kick still met him with the knee bent ~50 degrees.
     The foot stops when it touches (contact: the ball of the foot against
     the belly zone, a 16 cm sphere whose front is 17 cm ahead of his
     centre), and from 1.18 m that happens 13 cm before the leg is out. From
     1.24 m (1.35 x 0.92) it happens with the knee at ~30 degrees and 2.5 cm
     of leg still in hand; any further and a man leaning back is missed.)
     (11-25: contact is his real surface now, CBZ.bodyParts, not the zone
     sphere. The front of his shirt is 7 cm behind where the belly and liver
     spheres stood, so every blow to the trunk has 7 cm further to go: the
     trunk blows are thrown from 7 cm (x 1/0.92) nearer. The front kick is
     back at 1.28: the same ~25-30 degree knee at contact, on the shirt.) */
  const REACH = {
    jab: 1.28, cross: 1.30, hook: 1.00, upper: 0.87, body: 1.05, bodyStraight: 1.13, overhand: 1.42,
    elbow: 0.92, headbutt: 0.74, stab: 1.05, shove: 1.10, front: 1.28, round: 1.09, low: 1.06, knee: 0.57,
    gnp: 1.0, gnpElbow: 0.9, hammer: 1.0,
    // a man on the floor (V.groundKick): measured to the spot on him the foot
    // goes to, not to his root. The stomp comes down just in front of the
    // standing foot; the soccer kick meets him with the leg nearly out.
    stomp: 0.52, soccer: 0.74,
    // with a weapon in the hand the reach is the weapon's (the contact point
    // is carried out along the forearm by weapon.len, see WEAPON below)
    bat: 1.70, slash: 1.30, butt: 1.40,
    // behind a riot shield: to its face, its edge
    shieldFace: 0.98, shieldEdge: 1.0, shieldSweep: 1.05, shieldCharge: 1.15, shieldDrop: 0.95,
  };
  // ...without the weapon, for what is swung and what is put in him
  const ARMS = { bat: 1.18, slash: 1.10, stab: 0.86 };
  const POWER = {
    jab: 0.35, cross: 0.75, hook: 0.82, upper: 0.82, body: 0.70, bodyStraight: 0.62, overhand: 0.92,
    elbow: 0.80, headbutt: 0.85, stab: 0.55, shove: 0.55, front: 0.72, round: 0.95, low: 0.62, knee: 0.88,
    gnp: 0.62, gnpElbow: 0.86, hammer: 0.72, stomp: 0.95, soccer: 0.85,
    bat: 1.0, slash: 0.42, butt: 0.85,
    shieldFace: 0.80, shieldEdge: 0.86, shieldSweep: 0.78, shieldCharge: 1.0, shieldDrop: 0.95,
  };
  const isShield = (k) => k === "shieldFace" || k === "shieldEdge" || k === "shieldSweep" || k === "shieldCharge" || k === "shieldDrop";
  const shieldOf = (ch) => (ch && ch._rsh && CBZ.riotShield ? CBZ.riotShield.held(ch) : null);
  // the nearest a straight is thrown from (m, two adults): inside it he gives ground first
  // (the bent-arm blows have one too: two trunks and a folded arm do not fit in less. A hook thrown
  // from 46 cm put the upper arm 14 cm through the other man's guard)
  const NEAR = { jab: 0.80, cross: 0.82, bodyStraight: 0.72, overhand: 0.88, butt: 0.85,
    hook: 0.56, body: 0.56, upper: 0.50, elbow: 0.50 };
  /* WHERE HE WILL BE WHEN IT LANDS. A blow's step (in to its reach, or back
     to its near limit) was measured to where the other man stands NOW. He is
     often on his way somewhere: the rest of a stagger step (that was
     counted, and only when it took him away), or HIS OWN step in behind a
     blow of his own, which was not. Two inmates throwing at each other from
     1.3 m each stepped the whole way in to hooking range of where the other
     had been, and met 40-60 cm apart: chest to chest, arms and heads in
     each other, for the part pass to pull apart every frame. The player's
     exchanges did not show it only because the man he hits is mostly
     reeling, not stepping in. Returns metres along (ux, uz), the line from
     the striker to him: negative = he is coming nearer. */
  function closing(T, ux, uz) {
    let pend = 0;
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      if (m.a === T) pend += m.D * (1 - m.last) * (m.dx * ux + m.dz * uz);
    }
    const ts = strikeOf(T);
    if (ts && ts.lunge.D > 0.03) pend += ts.lunge.D * (1 - ts.lunge.last) * (ts.lunge.dx * ux + ts.lunge.dz * uz);
    return pend;
  }
  /* HOW FAR HIS HEAD IS OUT TOWARD YOU, metres past where a man in his stance
     carries it: doubled over or covering up it is half a metre nearer than
     his feet are. Negative: he is standing square, or leaning away. */
  function leanTo(tch, tp, from) {
    if (!tch || !tch.head) return 0;
    const dx = from.x - tp.x, dz = from.z - tp.z, d = Math.hypot(dx, dz) || 1;
    tch.head.getWorldPosition(_ln);
    return Math.max(-0.20, Math.min(0.55, ((_ln.x - tp.x) * dx + (_ln.z - tp.z) * dz) / d - 0.13 * (scaleOf(tch) / 0.7)));
  }
  const _ln = new THREE.Vector3();
  V.leanTo = function (t, from) { const B = bod(t); return B && B.ch && B.pos ? leanTo(B.ch, B.pos, from) : 0; };
  const _pk0 = { Ba: null, kind: null, att: null };
  const ZONE_MUL = { jaw: 1.3, head: 1.0, liver: 1.25, body: 0.8, legs: 0.6 };
  const FIST_R = 0.05;                      // m: the striking surface (knuckles, elbow point, shin)
  /* WEAPONS: what a held thing adds to a blow. len = how far up it from the
     middle of his fist the part that does the work is (m, on the drawn thing:
     weapons/appearances/handtools.js), tip = where it ends, two = swung with
     both hands, force = how much more of the swing arrives (a bat's head
     is moving and heavy; a knife adds nothing to the push, it cuts). The
     caller's opts.weapon may carry its own len/force; kind picks the row. */
  const WEAPON = {
    bat:     { len: 0.52, tip: 0.67, two: true, force: 1.6, r: 0.045 },
    pipe:    { len: 0.45, tip: 0.60, two: true, force: 1.5, r: 0.04 },
    club:    { len: 0.45, tip: 0.60, two: true, force: 1.5, r: 0.045 },
    crowbar: { len: 0.35, tip: 0.41, force: 1.5, r: 0.03 },
    baton:   { len: 0.37, tip: 0.45, force: 1.35, r: 0.03 },
    pickaxe: { len: 0.50, tip: 0.53, two: true, force: 1.65, r: 0.04, blade: true },
    hatchet: { len: 0.25, tip: 0.29, force: 1.45, r: 0.04, blade: true, sever: true },
    knife:   { len: 0.16, tip: 0.23, force: 1.0, r: 0.02, blade: true },
    shank:   { len: 0.12, tip: 0.17, force: 1.0, r: 0.02, blade: true },
    machete: { len: 0.36, tip: 0.51, force: 1.35, r: 0.03, blade: true, sever: true },
    sword:   { len: 0.58, tip: 0.87, force: 1.55, r: 0.03, blade: true, sever: true },
    katana:  { len: 0.56, tip: 0.80, two: true, force: 1.50, r: 0.03, blade: true, sever: true },
    rifle:   { len: 0.30, force: 1.4, r: 0.06 },
  };
  // a short blade: something to put in a man, not to swing at him
  function isShiv(w) { return !!w && (w.kind === "knife" || w.kind === "shank" || (!!w.blade && !WEAPON[w.kind])); }
  V.isShiv = isShiv;
  // something is in his right hand, and the hand is round it (actorweapons.js CBZ.gunHold)
  function handFull(ch) { const s = ch.sockets && ch.sockets.thirdPersonWeapon, o = s && s.children[0]; return !!(o && o.visible); }
  function weaponRow(w) {
    if (!w) return null;
    const row = WEAPON[w.kind] || null;
    return {
      len: lenOf(w), tip: row && row.tip || 0,
      force: w.force != null ? w.force : row ? row.force : (w.blade ? 1 : 1.3),
      r: row ? row.r : 0.04,
    };
  }
  function lenOf(w) { return w.len != null ? w.len : WEAPON[w.kind] ? WEAPON[w.kind].len : w.blade ? 0.12 : 0.3; }
  // what is in his hands, told to the pose (entities/meleeposes.js): a short blade kept by the hip, or something to swing, in one hand or both
  V.armed = function (ch, w) {
    const row = w ? WEAPON[w.kind] : null;
    ch.knifeOut = isShiv(w) ? 1 : 0; ch.armedR = w ? (row && row.two ? 2 : 1) : 0; ch._wLen = w ? lenOf(w) : 0;
  };
  function kindOf(kind) {
    if (kind === "kick" || kind === "teep" || kind === "pushKick") return "front";
    if (kind === "roundKick" || kind === "roundhouse") return "round";
    if (kind === "lowKick") return "low";
    if (kind === "uppercut") return "upper";
    if (kind === "batSwing") return "bat";
    if (kind === "knifeSlash") return "slash";
    if (kind === "rifleButt") return "butt";
    if (!kind || kind === "straight") return "cross";
    return kind;
  }
  function isKick(k) { return k === "front" || k === "round" || k === "low" || k === "knee" || k === "stomp" || k === "soccer"; }
  function isFloorKick(k) { return k === "stomp" || k === "soccer"; }
  V.powerOf = function (kind) { return POWER[kindOf(kind)] || 0.6; };
  // (w: what he hits with. A swing reaches as far as his arms and it together)
  V.reachOf = function (kind, a, w) {
    const k = kindOf(kind), B = a ? bod(a) : null, arms = w ? ARMS[k] : 0, row = arms ? WEAPON[w.kind] : null;
    const s = B && B.ch ? scaleOf(B.ch) / 0.7 : 1;
    return (arms ? arms + (k === "stab" && row && row.tip || lenOf(w)) : REACH[k] || 1.2) * s;
  };

  // ---- the pool ----
  const MAX = 48;
  const pool = [];
  const live = [];
  let serial = 0;
  function newRes() {
    return { landed: false, blocked: false, slipped: false, zone: null, dmgMul: 1, reaction: "none",
      point: new THREE.Vector3(), dir: { x: 0, z: 1 }, power: 0.5, kind: "jab", target: null, attacker: null,
      heavy: false, weapon: null, stagger: false, strike: null,
      parried: false, guardBroken: false, ko: false, force: 0, counter: false, blind: false };
  }
  function getSt() {
    let S = pool.pop();
    if (!S) S = { on: false, res: newRes(), aim: new THREE.Vector3(), lunge: { D: 0, dx: 0, dz: 0, last: 0 } };
    return S;
  }
  // (the player goes by two names, CBZ.player and the city's actor for him: his blow is his under either)
  function strikeOf(a) {
    const me = !!a && (a === CBZ.player || !!CBZ.city && a === CBZ.city.playerActor);
    for (let i = 0; i < live.length; i++) if (live[i].on && (live[i].att === a || me && live[i].Ba && live[i].Ba.isPlayer)) return live[i];
    return null;
  }
  V.strikeOf = strikeOf;

  const CAND = [];
  const EMPTY = {};
  const _v = new THREE.Vector3(), _w = new THREE.Vector3();

  /* ---- ZONES of a rig, refreshed at most once per frame ---- */
  let frameN = 0;
  function zonesOf(ch) {
    const MP = MPf();
    let Z = ch._vzS;
    if (!Z) Z = ch._vzS = MP.newZones();
    if (Z._f !== frameN) { MP.zones(ch, Z); Z._f = frameN; }
    return Z;
  }
  function segDist2(p, a, b) {
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
    const l2 = abx * abx + aby * aby + abz * abz;
    let t = l2 > 1e-9 ? ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = a.x + abx * t - p.x, dy = a.y + aby * t - p.y, dz = a.z + abz * t - p.z;
    return dx * dx + dy * dy + dz * dz;
  }
  // the aim point for a blow at this zone: the zone's surface facing the attacker
  function aimPoint(Z, level, kind, arm, from, out) {
    let c, r;
    if (level === "ground") {
      // his face where it lies: the skull's centre, lifted to its upper surface
      // (ON the skull, and a fist's length off it: the WRIST is what is sent
      // to the aim, and the fist is 11 cm of hand past it. Sent to a point
      // inside the head, as it was, every mounted punch ended 7 cm in his face.)
      out.copy(Z.head.c); out.y += Z.head.r * 0.9 + 0.11 * (Z.scale / 0.7);
      const dx = from.x - out.x, dz = from.z - out.z, d = Math.hypot(dx, dz) || 1;
      out.x += (dx / d) * Z.head.r * 0.45; out.z += (dz / d) * Z.head.r * 0.45;
      return out;
    }
    if (level === "floor") {
      // the middle of his trunk where it lies, whichever way up: a stomp
      // comes down on its upper surface, a soccer kick goes into the side
      // of it that faces the kicker
      out.copy(Z.cA).add(Z.dA).add(Z.cB).add(Z.dB).multiplyScalar(0.25);
      // (ON the trunk, not in it: the sole on its top, the instep on its side)
      if (kind === "stomp") { out.y += Z.chestR * 0.95; return out; }
      const dx = from.x - out.x, dz = from.z - out.z, d = Math.hypot(dx, dz) || 1;
      out.x += (dx / d) * Z.chestR * 1.3; out.z += (dz / d) * Z.chestR * 1.3;
      return out;
    }
    if (level === "legs") { out.copy(Z.lA).lerp(Z.lB, 0.55); r = Z.legR; c = out; }
    else if (level === "body") {
      if (kind === "body" || kind === "round") { c = Z.liver.c; r = Z.liver.r; }
      else { c = Z.belly.c; r = Z.belly.r; }
    } else { c = Z.jaw.c; r = Z.jaw.r; }
    if (c !== out) out.copy(c);
    const dx = from.x - out.x, dz = from.z - out.z, d = Math.hypot(dx, dz) || 1;
    out.x += (dx / d) * r * 0.55; out.z += (dz / d) * r * 0.55;   // just inside the surface
    return out;
  }
  // which zone does a strike point at P touch? (r = striking-surface radius)
  function hitZone(Z, P, r, lowOnly) {
    const jr = Z.jaw.r + r, hr = Z.head.r + r, lr = Z.liver.r + r, br = Z.belly.r + r, cr = Z.chestR + r, gr = Z.legR + r;
    if (lowOnly) {
      // a low kick is aimed at the thigh: the thighs first
      if (segDist2(P, Z.lA, Z.lB) <= gr * gr) { _legSide = "L"; return "legs"; }
      if (segDist2(P, Z.rA, Z.rB) <= gr * gr) { _legSide = "R"; return "legs"; }
    } else {
      const dj = P.distanceToSquared(Z.jaw.c);
      if (dj <= jr * jr) return "jaw";
      // the chin is the low front of the skull: a fist that meets the head
      // there has found the jaw
      if (P.distanceToSquared(Z.head.c) <= hr * hr) return dj <= 2.1 * jr * jr ? "jaw" : "head";
    }
    if (P.distanceToSquared(Z.liver.c) <= lr * lr) return "liver";
    if (P.distanceToSquared(Z.belly.c) <= br * br) return "body";
    if (segDist2(P, Z.cA, Z.cB) <= cr * cr || segDist2(P, Z.dA, Z.dB) <= cr * cr) return "body";
    if (segDist2(P, Z.lA, Z.lB) <= gr * gr) { _legSide = "L"; return "legs"; }
    if (segDist2(P, Z.rA, Z.rB) <= gr * gr) { _legSide = "R"; return "legs"; }
    return null;
  }
  let _legSide = "L";
  function forearmTouch(Z, P, r) {
    const ar = Z.armR + r;
    return segDist2(P, Z.fL, Z.wL) <= ar * ar || segDist2(P, Z.fR, Z.wR) <= ar * ar;
  }
  // is there a wall between the attacker's chest and the contact point?
  // physics.js's one collider ray, chest -> contact as a 3-D segment: a box's
  // y0/y1 band is honoured (the old XZ slab test read `c.minY/maxY`, fields no
  // collider has, so a knee-high table between two men stopped a punch), and
  // an oriented wall is its real body, not its bounding box. A box the
  // attacker's chest is already inside still counts as in the way.
  const _wHit = { hit: false, c: null, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 };
  const _wOpts = { any: true, inside: true };
  function walled(ax, ay, az, bx, by, bz) {
    if (CBZ.rayColliders) {
      try { if (CBZ.rayColliders(ax, ay, az, bx - ax, by - ay, bz - az, 1, _wHit, _wOpts)) return true; } catch (e) { /* no grid on this page */ }
    }
    if (CBZ.clearLineOfFire && CBZ.game && CBZ.game.mode === "city") {
      try { if (!CBZ.clearLineOfFire(ax, ay, az, bx, by, bz)) return true; } catch (e) { /* los not built */ }
    }
    return false;
  }

  /* ============================================================
     STRIKE
     ============================================================ */
  V.strike = function (att, tgt, opts) {
    opts = opts || EMPTY;
    const MP = MPf();
    // A clinch has its own one-handed blow. Do not start an independent
    // strike (or overwrite its IK) from an alternate attack input.
    const grip = V.sessionOf?.(att);
    if (grip?.verb === "grab" && (grip.a === att || grip.phase !== "approach")) return null;
    let kind = kindOf(opts.kind || "jab");
    if (kind === "shove" && !opts.light && typeof V.shove === "function" && tgt) return V.shove(att, tgt, opts);      // (light: both hands in his chest and out again, no hold)
    const Ba = bod(att);
    if (!Ba || !MP || Ba.dead() || Ba.down()) return null;
    const ch = Ba.ch;
    if (isShield(kind) && !shieldOf(ch)) kind = "cross";
    // one blow at a time: the next in a combination starts once the last is past its impact
    const prev = strikeOf(att);
    if (prev) {
      if (prev.p < 0.46 && !prev.landed) return null;
      if (ch && !prev.weapon && !opts.weapon && prev.level !== "ground" && MP.levelOf(kind) !== "ground") {
        // Hitstop freezes the strike clock. Wait for the actual recoil
        // before the next windup, even when contact happened very early.
        if (prev.p < (prev.kick || isKick(kind) ? 0.70 : 0.54)) return null;
        if (!prev.kick && !isKick(kind)) MP.beginCombo?.(ch);
      }
      if (ch) { if (prev.kick) ch.kickT = 0; else ch.punchT = 0; }
      finish(prev, true);
    }
    if (live.length >= MAX) return null;
    /* RANGE, BOTH WAYS. A blow used to step IN to its range and never out:
       after a hook or a knee had closed the two men up, the next kick was
       thrown chest to chest, the leg folded between them. A long kick is
       thrown from its own distance: closer than that the striker takes the
       ground back first (a step back on his feet, the same root-and-feet
       step as the lunge, reversed), and with a wall behind him or too much
       to make up he throws the knee, which is the kick that belongs there.
       A straight punch has a near limit too (NEAR): inside it he gives a
       short step back so the arm has room to go out. */
    let aim0 = tgt || null;
    if (!aim0 && opts.candidates) { _pk0.Ba = Ba; _pk0.kind = kind; _pk0.att = att; aim0 = pickAim(_pk0, opts); _pk0.Ba = _pk0.att = null; }
    // (the man on the other side of a shut door is not who it lands on)
    if (aim0 && !tgt && Ba.isPlayer && Ba.pos && !isShield(kind)) { const q = bod(aim0), tq = q && q.pos, a = Ba.pos; if (tq && walled(a.x, (a.y || 0) + 1.2, a.z, tq.x, (tq.y || 0) + 1.2, tq.z)) aim0 = null; }
    let backD = 0;
    if (aim0 && opts.lunge !== false && Ba.pos && !opts.standAt) {
      const Bt0 = bod(aim0), tp0 = opts.aimAt || (Bt0 && Bt0.pos), ap0 = Ba.pos;
      const floorK = isFloorKick(kind);
      const long = kind === "front" || kind === "round" || kind === "low" || floorK;
      const sc0 = ch ? scaleOf(ch) / 0.7 : 1;
      const want0 = long ? V.reachOf(kind, att) * 0.92 : (NEAR[kind] || 0) * sc0;
      if (tp0 && want0 > 0) {
        const dx0 = tp0.x - ap0.x, dz0 = tp0.z - ap0.z, d0 = Math.hypot(dx0, dz0) || 1e-4;
        // (measured to where he will be: see closing)
        const back = want0 - (d0 + closing(aim0, dx0 / d0, dz0 / d0) - (long || !Bt0 || !Bt0.pos ? 0 : Math.max(0, leanTo(Bt0.ch, Bt0.pos, ap0))));
        if (back > (long ? 0.08 : 0)) {
          const cap = long ? 0.55 : 0.30, y0 = (ap0.y || 0) + 0.6, far = Math.min(back, cap) + 0.4;
          const shut = walled(ap0.x, y0, ap0.z, ap0.x - dx0 / d0 * far, y0, ap0.z - dz0 / d0 * far);
          if (long && !floorK && (shut || back > cap) && d0 < 0.95 * sc0) kind = "knee";
          else if (!shut) backD = Math.min(back + (long ? 0 : 0.08), cap);
        }
      }
    }
    const kick = isKick(kind);
    const S = getSt();
    S.on = true; S.id = ++serial;
    S.att = att; S.tgt = tgt || null; S.Ba = Ba; S.kind = kind; S.kick = kick;
    S.heavy = !!opts.heavy; S.weapon = opts.weapon || null; S.opts = opts;
    if (!prev && ch && !(ch._mK > 0.5) && !kick && !S.weapon && !isShield(kind) && MP.levelOf(kind) !== "ground") MP.beginCombo?.(ch);
    if (isShield(kind) && ch === CBZ.playerChar && CBZ.riotShield.onBlow) CBZ.riotShield.onBlow(kind);
    S.wrow = isShield(kind) ? null : weaponRow(S.weapon); S.sheet = null; S.met = null;
    S.level = MP.levelOf(kind);
    // (what is held is in the right hand, whichever way round he stands)
    S.arm = isShield(kind) ? "l" : opts.arm || (ch ? (kick ? MP.legFor(ch, kind) : S.weapon ? "r" : MP.armFor(ch, kind)) : "r");
    const gas = ch ? clamp01(ch.winded || 0) : 0;
    // (no two alike: a tenth faster or slower, by the count of what he has thrown)
    const vary = Math.sin(((ch && ch._mSwingN) || 0) * 2.399 + ((ch && ch.phase) || 0) * 5.1);
    S.dur = MP.durOf(kind, S.heavy) * (1 + 0.25 * gas + 0.09 * vary) * (opts.speed ? 1 / opts.speed : 1);
    S.power = clamp01((opts.power != null ? opts.power : (POWER[kind] || 0.6) + (S.heavy ? 0.18 : 0)) * (1 - 0.35 * gas));
    S.t = 0; S.p = 0; S.landed = false; S.whiffed = false; S.aimLocked = false; S.hasAim = false; S.beat = false;
    S.wall = null; S.lastPT = -1; S.stall = 0; S.walled = false; S.turn = 0; S.faceYaw = null; S.pvOk = false; S._hd = 0; S._hOn = false;
    S.rng = opts.rng || Math.random;
    // opts.aimErr (m): how far off the line this hand throws (a novice ~0.1,
    // a pro ~0.02); lateral and vertical, fixed for the blow
    S.ex = 0; S.ey = 0;
    if (opts.aimErr > 0) {
      const u = S.rng() * TAU, rr = opts.aimErr * Math.sqrt(S.rng()) * 1.4;
      S.ex = Math.cos(u) * rr; S.ey = Math.sin(u) * rr * 0.8;
    }
    S.lunge.D = 0; S.lunge.last = 0;
    S.rng = opts.rng || Math.random;
    const res = S.res;
    res.landed = false; res.blocked = false; res.slipped = false; res.zone = null; res.dmgMul = 1; res.shield = false;
    res.parried = false; res.guardBroken = false; res.ko = false; res.force = 0; res.counter = false; res.blind = false;
    res.reaction = "none"; res.stagger = false; res.kind = kind; res.heavy = S.heavy;
    res.weapon = S.weapon; res.attacker = att; res.target = null; res.power = S.power; res.strike = S;
    // the player swings at whoever is in front: pick the aim among the candidates
    S.aimT = aim0;
    // ---- the swing on the rig ----
    if (ch) {
      ch._mSwingN = (ch._mSwingN || 0) + 1;
      if (kick) {
        ch.kickKind = MP.kickKey(kind); ch.kickLeg = S.arm; ch.kickDur = S.dur; ch.kickT = S.dur;
        ch.kickLandP = -1; ch.kickAim = null;
      } else {
        ch.punchKind = kind; ch.punchArm = S.arm; ch.punchDur = S.dur; ch.punchT = S.dur;
        ch.punchLandP = -1; ch.punchAim = null; ch.punchLevel = S.level;
      }
      if (typeof ch.setHandPose === "function" && !kick) {
        const full = handFull(ch);
        if (isShield(kind)) { /* (the fist stays round its bar) */ }
        else if (kind === "shove") ch.setHandPose(full ? "l" : "both", "open");
        else if (!full || S.arm === "l") ch.setHandPose(S.arm, S.weapon ? CBZ.carry && CBZ.carry.wielding(ch) || "grip" : "fist");
      }
      if (!kick && !isShield(kind)) V.armed(ch, S.weapon);
    }
    // ---- square up, and step in if he is out of reach ----
    const T = S.aimT;
    if (T) {
      const Bt = bod(T), tp = opts.aimAt || (Bt && Bt.pos), ap = Ba.pos;
      if (tp && ap) {
        const dx = tp.x - ap.x, dz = tp.z - ap.z, d = Math.hypot(dx, dz) || 1e-4;
        /* HE TURNS TO FACE HIM, HE IS NOT TURNED. The root used to be put
           85% of the way round on the frame the blow began: up to 60
           degrees in one frame, the whole body spun like a figure on a
           pole. He turns at the rate a man pivots (stepStrike, TURN_RATE)
           while the blow winds up; the fist or foot is aimed at a point in
           the world, so it goes to the man whether or not the chest has
           finished coming round, and the feet are planted feet that step
           round after him. snap >= 1 still faces at once (a caller that
           has already placed him), snap 0 does not turn him at all. */
        const snap = opts.snap != null ? opts.snap : 0.85;
        if (snap >= 1) Ba.face(Math.atan2(dx, dz), 1);
        else if (snap > 0) S.turn = 1;
        if (opts.lunge !== false && ch) {
          // follow a man you have backed up: the rest of his stagger step counts
          // (and a man stepping in behind a blow of his own is that much nearer when this lands: closing)
          const pend = closing(T, dx / d, dz / d);
          // the reach table is measured against a man in his stance, chin
          // out over the lead foot; one standing square carries his head a
          // hand further back, and the step has to cover that too
          let chin = 0;
          const tch0 = Bt.ch;
          if (tch0 && tch0.parts && S.level !== "legs" && !kick) {   // (a kick goes to the body: his chin is not its range)
            chin = -leanTo(tch0, tp, ap);
          }
          /* A KICK IS THROWN OFF A FOOT THAT IS ON THE FLOOR. The step and
             the kick used to start on the same frame: the standing foot was
             in the air making the step while the kicking foot was already
             coming up to the chamber, and the root slid the whole distance
             (up to 0.75 m in a quarter of a second) with nothing under it.
             The step is taken first, at a step's pace for its length; the
             kick's own clock starts as the standing foot comes down
             (ch.kickT above its duration is the wait: meleeposes and the
             contact pass both read that as "not begun"), and the hips are
             still arriving over that foot when the leg goes out. */
          const kickWait = function (stepT, share) {
            if (!kick) return;
            ch.kickT = S.dur + stepT * share;
          };
          if (backD > 0.03) {
            // too close for this blow: the rear foot goes back first and the root follows
            S.lunge.D = backD; S.lunge.dx = -dx / d; S.lunge.dz = -dz / d; S.lunge.last = 0;
            const stepT = kick ? 0.20 + 0.30 * backD : S.dur * 0.5;
            const fs0 = MP.startStep(ch, 0, -backD / scaleOf(ch), stepT, MP.leadSide(ch) === "l" ? "R" : "L");
            fs0.world = true; fs0.wx = -dx / d * backD / scaleOf(ch); fs0.wz = -dz / d * backD / scaleOf(ch);
            kickWait(stepT, 0.9);                                 // both feet are back and down
          }
          const need = backD > 0.03 ? 0 : d + pend + chin - V.reachOf(kind, att, S.weapon) * 0.92;
          const maxL = opts.maxLunge != null ? opts.maxLunge : (Ba.isPlayer ? 0.75 : 0.45);
          /* (NOT INTO A MAN WHO IS DOWN. A standing blow at a man on the floor
             or on one knee cannot land (he is kicked or mounted, V.groundKick
             / V.groundStrike), but it still took its step to its range of
             his ROOT: a knee stepped 0.7 m in and stood the attacker's
             thigh in a kneeling man's chest. Thrown from where he stands.) */
          let D = Bt.down() && !isFloorKick(kind) && S.level !== "ground" && kind !== "shieldDrop" ? 0 : Math.max(0, Math.min(maxL, need));
          // (opts.standAt: the caller has chosen the spot on the floor he throws it from: the step goes THERE)
          let lx = dx / d, lz = dz / d;
          if (opts.standAt) {
            const qx = opts.standAt.x - ap.x, qz = opts.standAt.z - ap.z, ql = Math.hypot(qx, qz);
            D = Math.min(ql, maxL + 0.35);
            if (ql > 1e-4) { lx = qx / ql; lz = qz / ql; }
          }
          if (D > 0.03 && !walled(ap.x, (ap.y || 0) + 1.2, ap.z, tp.x, (tp.y || 0) + 1.2, tp.z)) {
            S.lunge.D = D; S.lunge.dx = lx; S.lunge.dz = lz; S.lunge.last = 0;
            const lead = MP.leadSide(ch) === "l" ? "L" : "R";
            // the lead foot goes first; the root arrives by the impact beat
            const stepT = kick ? 0.22 + 0.30 * D : S.dur * 0.62;
            const fs1 = MP.startStep(ch, 0, D / scaleOf(ch), stepT, lead);
            // (the step is a line on the floor: the root is still turning to face him as it is taken)
            fs1.world = true; fs1.wx = lx * D / scaleOf(ch); fs1.wz = lz * D / scaleOf(ch);
            kickWait(stepT, 0.5);                                 // the lead foot has landed (meleeposes: s1 is down by 0.55)
          }
        }
      }
    }
    if (!T && opts.faceYaw != null) { S.turn = 1; S.faceYaw = opts.faceYaw; }
    /* A KICK AT A THING, not at a man (opts.at: the spot on a door; opts.standAt: the
       place on the floor he kicks it from): he steps there, plants, and the sole goes to the spot. */
    if (!T && opts.at && (kick || isShield(kind)) && ch && Ba.pos) {
      if (kick) ch.kickAim = opts.at;
      const q = opts.standAt, lx = q ? q.x - Ba.pos.x : 0, lz = q ? q.z - Ba.pos.z : 0, D = Math.min(0.8, Math.hypot(lx, lz));
      if (D > 0.05) {
        const l = Math.hypot(lx, lz), stepT = 0.22 + 0.3 * D, fs = MP.startStep(ch, 0, D / scaleOf(ch), stepT, MP.leadSide(ch) === "l" ? "L" : "R");
        S.lunge.D = D; S.lunge.dx = lx / l; S.lunge.dz = lz / l; S.lunge.last = 0;
        fs.world = true; fs.wx = lx / l * D / scaleOf(ch); fs.wz = lz / l * D / scaleOf(ch); if (kick) ch.kickT = S.dur + stepT * 0.8;
      }
    } else if (!T && !opts.onBeat && ch && Ba.pos && (opts.onWorld || Ba.isPlayer) && !isShield(kind) && S.level !== "ground" && S.level !== "floor") meetWall(S, MP);
    live.push(S);
    return S;
  };
  /* ---- WHAT IT RUNS INTO WHEN NOBODY IS THERE ----------------------------------
     Owner: "I can punch and my arm goes thru the door glitchy". A blow at nobody had no end: the arm went out its
     whole length into whatever stood in front of him, a door, a wall, a shop window, up to the elbow. It is looked at
     once, when the blow begins, along the way he will be facing: the nearest solid face within his step and his
     reach. He takes the step that puts it at the end of his arm (in, or back when he stands against it); the
     knuckles, the sole or the head of what he holds go to that face and not further; there they stop, and
     whoever owns the thing is told (opts.onWorld(S, wall)). In first person the same place stops the fist
     (systems/fpsmode.js asks V.wallOf).
     wall: { x, y, z, nx, ny, nz, dist, kind "door" "wall" "glass" "car" "machine", door, ref } */
  const TO_WALL = { jab: 1.09, cross: 1.10, bodyStraight: 1.0, body: 0.90, hook: 0.88, overhand: 1.10, upper: 0.76, elbow: 0.70, headbutt: 0.55, stab: 1.0, front: 1.02, round: 0.95, low: 0.92, knee: 0.48 };
  const _wo = new THREE.Vector3(), _wd = new THREE.Vector3();
  function solidAhead(x, y, z, dx, dz, far) {
    let h = null; const D = CBZ.doorwork ? CBZ.doorwork.ray(x, y, z, dx, 0, dz, far) : null;
    if (D) h = { x: D.x, y: D.y, z: D.z, nx: D.nx, ny: 0, nz: D.nz, dist: D.t, kind: "door", door: D.d, ref: null };
    const near = function (px, py, pz, n, t, kind, ref) {
      const den = -(n.x * dx + n.z * dz); if (den < 0.34 || n.y > 0.6 || t > far) return;
      // (the box a shut street door keeps the doorway with stands four times as thick as the door)
      if (h && t > h.dist - (h.kind === "door" ? 0.34 : 0.002)) return; h = { x: px, y: py, z: pz, nx: n.x, ny: n.y, nz: n.z, dist: t, kind: kind, door: null, ref: ref || null };
    };
    _wo.set(x, y, z); _wd.set(dx, 0, dz);
    const I = CBZ.heldItem; let s = null; if (I && I.surface) try { s = I.surface(_wo, _wd, far); } catch (e) { s = null; }
    // (what is drawn there, when it is no more than a hand behind the box the wall is walked into)
    if (s && s.kind !== "car" && s.kind !== "machine" && CBZ.surfaceHit) { const q = CBZ.surfaceHit(x, y, z, dx, 0, dz, Math.min(far, s.dist + 0.25), true); if (q && q.normal && q.distance > s.dist && -(q.normal.x * dx + q.normal.z * dz) > 0.34) s = { kind: "wall", point: q.point, normal: q.normal, dist: q.distance }; }
    if (s) near(s.point.x, s.point.y, s.point.z, s.normal, s.dist, s.kind === "ground" ? "wall" : s.kind, s.ref);
    else if (!I && CBZ.rayColliders) try { if (CBZ.rayColliders(x, y, z, dx * far, 0, dz * far, 1, _wHit, _wOpts)) near(_wHit.x, _wHit.y, _wHit.z, { x: _wHit.nx, y: _wHit.ny, z: _wHit.nz }, _wHit.t * far, "wall"); } catch (e) { /* no grid */ }
    const G = CBZ.cityShatterRay && CBZ.cityShatterRay(x, y, z, dx, 0, dz, far, false, { dry: true }); if (G && (!h || h.kind !== "door")) { if (h && G.dist <= h.dist + 0.1) h = null; near(x + dx * G.dist, y, z + dz * G.dist, { x: G.nx, y: 0, z: G.nz }, G.dist, "glass", G.pane); }
    return h;
  }
  function meetWall(S, MP) {
    const ch = S.Ba.ch, ap = S.Ba.pos, o = S.opts, k = scaleOf(ch) / 0.7, yaw = S.faceYaw != null ? S.faceYaw : S.Ba.yaw(), dx = Math.sin(yaw), dz = Math.cos(yaw), arm = S.wrow && S.wrow.len > 0 ? S.wrow.len * 0.75 : 0;
    const own = S.Ba.isPlayer && ch === CBZ.playerChar && CBZ.fpsActive && CBZ.fpsActive(), want = ((TO_WALL[S.kind] || 0.62) + (own && !S.kick ? -0.08 : 0)) * k + arm;
    const y = (ap.y || 0) + k * (S.kick ? (S.kind === "low" ? 0.42 : 0.86) : S.level === "body" ? 1.08 : 1.32);
    const W = solidAhead(ap.x, y, ap.z, dx, dz, want + (o.lunge === false ? 0.06 : 0.5)); if (!W) return;
    S.wall = W; S.wp = 9; S.wd = 0; W.arm = arm;
    const D = o.lunge === false ? 0 : W.dist - want, back = D < 0, L = back ? Math.min(-D, 0.5) : D, sx = back ? -dx : dx, sz = back ? -dz : dz;
    if (L > 0.05 && !(back && walled(ap.x, (ap.y || 0) + 0.6, ap.z, ap.x + sx * (L + 0.36), (ap.y || 0) + 0.6, ap.z + sz * (L + 0.36)))) {
      const stepT = S.kick ? 0.22 + 0.3 * L : S.dur * 0.42, lead = MP.leadSide(ch) === "l", fs = MP.startStep(ch, 0, (back ? -L : L) / scaleOf(ch), stepT, lead === back ? "R" : "L");
      S.lunge.D = L; S.lunge.dx = sx; S.lunge.dz = sz; S.lunge.last = 0; fs.world = true; fs.wx = sx * L / scaleOf(ch); fs.wz = sz * L / scaleOf(ch); if (S.kick) ch.kickT = S.dur + stepT * 0.8;
    }
    if (S.kick) { if (S.kind !== "knee") { S.aim.set(W.x - dx * 0.024 * k, W.y - 0.057 * k, W.z - dz * 0.024 * k); ch.kickAim = S.aim; } }
    else if (!arm) { S.aim.set(W.x + dx * 0.012 * k, W.y, W.z + dz * 0.012 * k); ch.punchAim = S.aim; }
  }
  // every frame till it is there: how far the knuckles, the sole, the blade's head are from that face
  function wallContact(S, ch, MP, beatP) {
    const W = S.wall, p = S.p, drv = S.kick ? (MP.kickDrive ? MP.kickDrive(p) : 1) : MP.drive(p), arm = !!S.wrow && !S.kick && S.arm !== "l";
    const at = arm && CBZ.carry && CBZ.carry.along(ch, S.wrow.len, _v) ? 1 : (MP.strikePoint(ch, S.kind, S.arm, _v), 0);
    let pen = (_v.x - W.x) * W.nx + (_v.y - W.y) * W.ny + (_v.z - W.z) * W.nz;
    if (arm && !at && S.wrow.len > 0) pen -= S.wrow.len;
    if (drv < 0.2 && p < beatP || pen > 0.012 && p < beatP) { S.wp = pen; S.wd = drv; return; }
    if (pen > 0.2) { S.wall = null; return; }                          // (he turned away from it: it never got there)
    // at the beat the arm is out and the aim is the face of it; before the beat the drive at which it touched is solved from the two frames
    const d = p >= beatP ? 1 : pen < 0 && S.wp > 0 && S.wp < 8 && drv > S.wd + 1e-4 ? S.wd + (drv - S.wd) * S.wp / (S.wp - pen) : drv;
    S.landed = true;
    if (S.kick) { ch.kickLandP = p; ch._mKLandE = d; } else { ch.punchLandP = p; ch._mLandD = d; if (at && MP.meet) MP.meet(ch, d); }
    ch.freezeT = Math.max(ch.freezeT || 0, S.heavy || S.kick ? 0.055 : 0.034);
    W.x = _v.x - W.nx * pen; W.y = _v.y - W.ny * pen; W.z = _v.z - W.nz * pen;
    if (S.Ba.isPlayer && ch === CBZ.playerChar) { if (!S.kick && CBZ.fpsPunchLanded) CBZ.fpsPunchLanded(S.kind, S.heavy); if (CBZ.shake) CBZ.shake(S.heavy ? 0.16 : 0.07); }
    if (S.opts.onWorld) S.opts.onWorld(S, W); else if (CBZ.sfx && S.Ba.isPlayer) CBZ.sfx(W.kind === "car" ? "metal_hit" : "punch", { volume: 0.4 });
  }
  V.wallOf = function (a) { const S = strikeOf(a); return S && S.wall || null; };
  // a kick is a strike with the leg: opts.kind "kick" (front) | "roundKick" | "lowKick" | "knee"
  V.kick = function (att, tgt, opts) {
    const o = opts || EMPTY;
    const k = o.kind === "roundKick" || o.kind === "round" ? "roundKick" : o.kind === "lowKick" || o.kind === "low" ? "lowKick" : o.kind === "knee" ? "knee" : "kick";
    if (o.kind === k) return V.strike(att, tgt, o);
    const c = Object.assign({}, o); c.kind = k;
    return V.strike(att, tgt, c);
  };
  function pickAim(S, opts) {
    CAND.length = 0;
    try { opts.candidates(CAND); if (opts.floor && S.kind === "shieldDrop") opts.floor(CAND); } catch (e) { CAND.length = 0; }
    // (opts.faceYaw: where he is LOOKING, when the body has not turned there yet)
    const Ba = S.Ba, ap = Ba.pos, yaw = opts.faceYaw != null ? opts.faceYaw : Ba.yaw();
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const range = V.reachOf(S.kind, S.att, S.weapon) + (opts.maxLunge != null ? opts.maxLunge : 0.75) + 0.15;
    let best = null, bs = 1e9;
    for (let i = 0; i < CAND.length; i++) {
      const c = CAND[i];
      if (!c || c === S.att) continue;
      const B = bod(c);
      if (!B || !B.pos || B.dead() || B.down() !== (S.kind === "shieldDrop")) continue;
      const dx = B.pos.x - ap.x, dz = B.pos.z - ap.z, d = Math.hypot(dx, dz);
      if (d > range || d < 0.05) continue;
      const dot = (dx * fx + dz * fz) / d;
      if (dot < 0.45) continue;
      const score = d - dot * 0.8;
      if (score < bs) { bs = score; best = c; }
    }
    return best;
  }

  function finish(S, quiet) {
    if (!S.on) return;
    S.on = false;
    const ch = S.Ba && S.Ba.ch;
    if (ch) { if (S.kick) ch.kickAim = null; else ch.punchAim = null; }
    const i = live.indexOf(S);
    if (i >= 0) live.splice(i, 1);
    S.att = S.tgt = S.aimT = S.Ba = S.opts = S.wall = null;
    S.res.target = S.res.attacker = null;
    if (pool.length < MAX) pool.push(S);
    void quiet;
  }
  V.cancelStrike = function (a) {
    const S = strikeOf(a);
    const B = bod(a), ch = B && B.ch;
    if (ch) { ch.punchT = 0; ch.kickT = 0; }
    if (S) finish(S, true);
  };

  /* ---- the resolution: contact → result → callbacks → reaction ---- */
  function resolveOn(S, c, zone, P, blocked) {
    const res = S.res, Ba = S.Ba, Bt = bod(c), MP = MPf();
    const ap = Ba.pos, tp = Bt.pos;
    let dx = tp.x - ap.x, dz = tp.z - ap.z;
    const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    res.zone = zone; res.target = c;
    res.point.copy(P); res.dir.x = dx; res.dir.z = dz;
    // HOW MUCH ARRIVES (see CONDITION): the swing, the bodies, the moment
    const F = forceOf(S, c, Bt, dx, dz);
    res.force = F;
    const tc = condOf(c);
    if (Bt.ch) Bt.ch._mCond = tc;                                 // (his rig shows it: meleeposes.js ROCKED)
    if (S.sheet) {
      // ON HIS SHIELD: it takes the mark and the damage, his arm the push (entities/shieldarm.js)
      const H = shieldOf(Bt.ch); res.shield = true;
      if (isShield(S.kind)) S.lunge.D *= 0.25;                  // (sheet against sheet: he is stopped, not let through)
      if (H) CBZ.riotShield.hit(H, { s: S.sheet.s, y: S.sheet.y, melee: isShield(S.kind) ? "shield" : S.kick ? "kick" : S.weapon ? S.weapon.kind : "fist", force: 0.5 + 0.7 * F, dir: res.dir });
    } else if (blocked) {
      // THE GUARD: raised in the last beat before the blow it is a PARRY (the
      // blow is turned aside and the thrower is left open); held, it takes it
      // on the forearms and pays for it; a guard with nothing left in it caves
      const tch = Bt.ch;
      if (!S.kick && tch && tch.blockAt != null && clock - tch.blockAt <= PARRY_T) {
        res.parried = true;
        const oc = condOf(S.att);
        oc.openT = Math.max(oc.openT, 0.55);
      } else {
        tc.gst -= F * GUARD_COST;
        if (tc.gst < 0) {
          tc.gst = 0.15; blocked = false; res.guardBroken = true;
          if (tch) { tch.blockT = 0; tch.blockK = Math.min(tch.blockK || 0, 0.3); }
        }
      }
    }
    res.landed = !blocked; res.blocked = !!blocked;
    res.dmgMul = S.sheet ? 0 : (ZONE_MUL[zone] || 1) * (res.parried ? 0 : blocked ? 0.2 : res.guardBroken ? 0.6 : 1);
    res.stagger = !blocked && (F >= 0.72 || S.power >= 0.72) && zone !== "legs";
    if (blocked) res.reaction = "block";
    else if (S.kind === "shove") res.reaction = "stagger";
    else if (isShield(S.kind)) res.reaction = bashAnswer(S, c, tc, zone, F, res);
    else res.reaction = bodyAnswer(S, c, tc, zone, F, res);
    const again = S.landed && isShield(S.kind);                 // (the second man it meets does not stop it a second time)
    S.landed = true;
    // the attacker's rig stops ON him (or bounces off the guard)
    const ch = Ba.ch;
    if (ch && !again) {
      if (S.kick) { ch.kickLandP = S.p; ch._mKLandE = MP.kickDrive ? MP.kickDrive(S.p) : Math.sin(clamp01((S.p - 0.22) / 0.5) * Math.PI); }
      else {
        ch.punchLandP = S.p; ch._mLandD = MP.drive(S.p);
        if (blocked && (S.kind !== "slash" || res.parried)) ch.punchT = Math.min(ch.punchT, ch.punchDur * (1 - (MP.BEAT.bounce || MP.BEAT.recover)));
      }
    }
    if (!blocked && Bt.ch) { const b = Bt.ch._blow || (Bt.ch._blow = {}); b.kind = S.kind; b.arm = S.arm === "l" || S.arm === "L" ? "l" : "r"; b.zone = zone; b.at = CBZ.now; }      // (how he goes down, if he does: meleeposes.js blowFall)
    const o = S.opts;
    if (blocked) { if (o.onBlocked) o.onBlocked(res); else if (o.onLand && !res.shield) o.onLand(res); }
    else if (o.onLand) o.onLand(res);
    applyReaction(S, c, Bt);
  }
  V.landOn = resolveOn;
  function applyReaction(S, c, Bt) {
    if (!S.Ba || !Bt) return;   // the strike was torn down in onLand (attacker gone mid-swing)
    const res = S.res, tch = Bt.ch;
    const bothP = S.Ba.isPlayer || Bt.isPlayer;
    const stop = res.blocked ? 0.035 : 0.045 + 0.065 * res.power, hold = !!S.opts.hold;      // (hold: he has him by the collar, and goes on: systems/wrestle.js V.knife)
    if (!hold) V.hitstop(S.att, c, stop, bothP);
    if (bothP && CBZ.shake) CBZ.shake(res.blocked ? 0.15 : 0.16 + 0.42 * res.power);
    if (S.Ba.isPlayer && CBZ.fpsPunchLanded) CBZ.fpsPunchLanded(S.kind, S.heavy || res.power > 0.8);
    const r = res.reaction;
    // the heavier man puts more of himself through the other
    const mass = massRatio(S.att, c);
    if (r === "dead" || r === "none") { /* the caller owns it */ }
    // no human rig (an animal): no human fall to play, and a `ko` stamped on
    // it would never wear off (nothing tracks a rigless fall) and blind it
    // for good. The caller's damage is the whole answer.
    else if (!tch) { /* the caller owns it */ }
    else if (r === "block" && res.shield) {
      // (behind it he is only pushed: back a step, or off his feet by a charge)
      if (S.kind === "shieldCharge" && res.force > 0.95 && !Bt.isPlayer) V.knockdown(c, { dir: res.dir, ko: false, power: res.power, dur: 1.0 + 0.6 * S.rng() });
      else if (Bt.pos && !Bt.isPlayer) stepAlong(c, Bt, tch, res.dir.x, res.dir.z, (0.04 + 0.22 * Math.min(1.4, res.force)) * mass, 0.28);
    }
    else if (r === "block") {
      if (tch) { tch.blockT = Math.max(tch.blockT || 0, 0.3); tch.blockHitT = 0.2; }
      if (res.parried) {
        // turned aside: HIS arm is thrown wide and his weight goes past you —
        // a half step and an open beat (condition.openT) the other man can use
        V.react(S.att, { zone: "body", reaction: "stagger", stagger: true, power: 0.35, dir: { x: res.dir.x, z: res.dir.z }, mass: 0.6 });
      } else if (Bt.pos && !Bt.isPlayer) {
        // the forearms took it, the feet pay for it: a short step back along the blow
        stepAlong(c, Bt, tch, res.dir.x, res.dir.z, (0.05 + 0.13 * res.power) * mass, 0.26);
      }
    } else if (r === "knockdown") {
      condOf(c).downs++;
      V.knockdown(c, { dir: res.dir, ko: !!res.ko, power: res.power,
        dur: res.ko ? KO_MIN + (KO_MAX - KO_MIN) * S.rng() : 0.9 + 0.8 * S.rng() });
    } else if (r === "kneel") {
      // the leg is gone under him: down onto that knee for a count
      condOf(c).downs++;
      V.knockdown(c, { variant: "kneel", side: _legSide === "R" ? 1 : -1, dir: res.dir, ko: false, dur: 1.0 + 0.6 * S.rng() });
    } else {
      // a liver shot he takes standing folds him like any body shot; only
      // the one that drops him is the liver reaction
      V.react(c, { zone: res.zone === "liver" && r !== "liver" ? "body" : res.zone, kind: S.kind, arm: S.arm, dir: res.dir, power: res.power, stagger: res.stagger || r === "stagger", reaction: r, legSide: _legSide, mass: mass, heavy: S.heavy, still: hold });
    }
    if (!res.blocked) {
      // the ledger (island modes) and the blade
      if (CBZ.trauma && CBZ.trauma.strike) {
        try {
          CBZ.trauma.strike(c, 3 + 7 * res.power, { dir: { x: res.dir.x, y: 0.3, z: res.dir.z }, fromX: S.Ba.pos.x, fromZ: S.Ba.pos.z,
            y: res.point.y - ((Bt.pos && Bt.pos.y) || 0), zone: res.zone, flesh: S.kind === "shove" ? 0.2 : 1 });
        } catch (e) { /* trauma off in this mode */ }
      }
      if (S.weapon && S.weapon.blade && CBZ.bodyWound) {
        // at the point the blade went in (no fromX: that bias drags a real
        // contact point 45 cm toward the attacker and scatters it)
        const trunk = res.zone === "body" || res.zone === "liver" || res.zone === "chest" ? trunkAt(tch, res.point) : null;
        if (trunk) noteHole(tch, "torso", res.point);
        try { CBZ.bodyWound(c, res.point, { melee: "blade", cal: 0.7, part: trunk, dir: { x: res.dir.x, y: 0, z: res.dir.z } }); } catch (e) { /* wounds off */ }
      }
      // the blood a landed blow throws (gore.js goreBlow: what was already
      // wet on him there, and off the fist or blade that swung)
      if (CBZ.goreBlow) CBZ.goreBlow(c, S.att, res.point, { dir: res.dir, dy: 0.35, force: res.force, zone: res.zone, blade: !!(S.weapon && S.weapon.blade) });
      // you beat him to the punch: whatever he was throwing is gone
      const his = strikeOf(c);
      if (his) finish(his, true);
      if (tch && (r !== "block")) { tch.punchT = 0; tch.kickT = 0; }
    }
  }
  // which mesh of his trunk a point is on (bent double, his thighs are nearer to it than his belly)
  const _ta = new THREE.Vector3();
  function trunkAt(ch, P) {
    const S = ch && ch.skinSlots, L = S && S.torso;
    let best = null, bd = 1e9;
    for (let i = L ? L.length : -1; i >= 0; i--) {
      const m = i < L.length ? L[i] : S.pelvis && S.pelvis[0];
      if (!m || !m.isMesh || !m.geometry || m.visible === false) continue;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const d = m.geometry.boundingBox.distanceToPoint(m.worldToLocal(_ta.copy(P)));
      if (d < bd) { bd = d; best = m; }
    }
    return best;
  }
  /* ============================================================
     CONDITION — what the fight has done to a body so far, and what a blow
     does to it. Before this a blow's outcome was its zone and a dice roll
     (22% of clean power shots to the jaw were a knockdown, whoever threw
     them and whoever took them): a gassed welterweight's arm punch dropped
     a fresh heavyweight as often as the reverse, nobody was ever "rocked",
     and a man could take forty body shots without his hands coming down.

     FORCE (res.force, ~0..2): the swing's power x how much body is behind
     it (sqrt of the mass ratio) x how fresh the arm is x the moment it met
     him — walking INTO a shot while throwing your own (COUNTER x1.35) or
     never seeing it come (BLIND, from the side or behind, x1.25: nothing
     braced, the head is loose on the neck) — x what is in the hand.

     THE BODY KEEPS THREE SHORT-TERM NUMBERS (a._mcond, V.condition(a)):
       daze  the head's: rocked. A clean one to the CHIN over his chin's
             tolerance switches him off (KO); a man already rocked goes down
             for a count off a good one (flash knockdown) and covers up.
             Wears off ~0.05/s. Where systems/vitals.js is loaded it is the
             authority on knockouts (the game's caller asks it); here the
             default never knocks a man OUT, only down.
       wind  the body's: every body shot takes breath and stamina; a liver
             shot that lands hard, or one more on a man with none left,
             drops him to a knee (the delayed fold every fighter knows).
       legs  the thighs': low kicks stack; past the line the leg goes and he
             drops onto that knee.
     plus gst, the GUARD's own stamina: every blow taken on the forearms
     costs it, and a guard with nothing left caves (res.guardBroken: the blow
     lands at 60%), and openT, the beat after a PARRY when he is wide open.
     ============================================================ */
  const PARRY_T = 0.2;          // s: a guard raised this close before the blow turns it aside
  const GUARD_COST = 0.32;      // guard stamina per unit of force taken on the forearms
  const KO_MIN = 6, KO_MAX = 14;
  function chinOf(a) {
    if (a && a.chin > 0) return a.chin;
    let c = 0.85 + 0.3 * (a && a._chinRoll != null ? a._chinRoll : Math.random());
    const r = a && a.ratings;
    if (r && r.toughness > 0) c *= 0.8 + r.toughness / 250;
    const m = massOf(a) / 80;
    c *= Math.pow(m < 0.4 ? 0.4 : m > 2.5 ? 2.5 : m, 0.25);
    try { a.chin = c; } catch (e) { /* frozen adapter */ }
    return c;
  }
  function condOf(a) {
    const o = isPlayer(a) ? (CBZ.player || a) : a;
    // `_mcond`, not `_mc`: NPC War's morale stamps `_mc = 1` ("counted") on
    // every man, and writing `.live` onto that number threw inside stepMan,
    // which aborted the whole sim sub-step: every fist fight froze solid.
    let c = o._mcond;
    if (!c) c = o._mcond = { daze: 0, wind: 0, legs: 0, gst: 1, openT: 0, downs: 0, chin: chinOf(o), live: false };
    if (!c.live) { c.live = true; conds.push(c); }
    return c;
  }
  // the records that are still wearing off, decayed by the pass's own dt
  // (never by differences of an absolute clock: those round differently
  // depending on how long the page has been up, and a seeded fight replays)
  const conds = [];
  function decayConds(dt) {
    for (let i = conds.length - 1; i >= 0; i--) {
      const c = conds[i];
      c.daze = Math.max(0, c.daze - 0.05 * dt);
      c.wind = Math.max(0, c.wind - 0.10 * dt);
      c.legs = Math.max(0, c.legs - 0.04 * dt);
      c.gst = Math.min(1, c.gst + 0.22 * dt);
      c.openT = Math.max(0, c.openT - dt);
      if (!c.daze && !c.wind && !c.legs && c.gst >= 1 && !c.openT) { c.live = false; conds.splice(i, 1); }
    }
  }
  V.condition = function (a) {
    if (!a) return null;
    const c = condOf(a);
    // the head's truth lives in vitals where a game keeps it
    const VT = CBZ.vitals;
    if (VT && VT.daze) { try { const d = VT.daze(isPlayer(a) ? CBZ.player : a); if (d > c.daze) c.daze = d; } catch (e) { /* no record */ } }
    return c;
  };
  function staminaOf(a) {
    const F = a && a._vfS;
    if (F && F.stam != null) return F.stam;
    const B = bod(a), ch = B && B.ch;
    return 1 - clamp01((ch && ch.winded) || 0);
  }
  function forceOf(S, c, Bt, dx, dz) {
    const res = S.res;
    // Weight already contributes to the creator's strength. Scale guard impact
    // and stagger with that same strength, keeping the defender's mass.
    const build = S.Ba.isPlayer && CBZ.game.mode === "city" && CBZ.careerBuild?.stats();
    const force = build ? build.strength * Math.sqrt(Math.max(0.5, Math.min(2, 78 / massOf(c)))) : Math.sqrt(massRatio(S.att, c));
    let F = S.power * force * (0.7 + 0.3 * staminaOf(S.att));
    // he was throwing: his weight was coming forward into it
    const his = strikeOf(c);
    res.counter = !!(his && his.p > 0.08 && his.p < 0.62 && !his.landed);
    if (res.counter) F *= 1.35;
    // he never saw it: a blow from his side or back finds a loose neck
    const yaw = Bt.yaw(), fx = Math.sin(yaw), fz = Math.cos(yaw);
    res.blind = (-dx * fx - dz * fz) < 0.25;
    if (res.blind) F *= 1.25;
    if (S.wrow) F *= S.wrow.force;
    return F * (0.88 + 0.24 * S.rng());
  }
  // the default answer of the body to an unblocked blow (the caller's onLand
  // may overrule it). Writes res.ko for a knockout.
  function bodyAnswer(S, c, tc, zone, F, res) {
    const chin = tc.chin || 1;
    const vitals = !!(CBZ.vitals && CBZ.vitals.blunt);
    const pl = isPlayer(c);
    const kdBlocked = pl && CBZ.player && (CBZ.player._kdGrace || 0) > 0;
    if (zone === "jaw" || zone === "head") {
      const jaw = zone === "jaw";
      tc.daze += F * (pl ? (jaw ? 0.32 : 0.20) : (jaw ? 0.55 : 0.34)) / chin;
      if (!vitals) {
        // THE BUTTON: a clean shot on the point of the chin past what this
        // chin can take, or one more on a man who is already out on his feet
        if (!kdBlocked && ((jaw && F / chin >= (pl ? 1.35 : 0.92)) || tc.daze >= (pl ? 1.25 : 1.0))) { res.ko = true; tc.daze = pl ? 0.25 : 0.6; return "knockdown"; }
        // ROCKED: a good one on a man already rocked puts him down for a count
        if (!kdBlocked && tc.daze >= (pl ? 0.8 : 0.55) && F >= (pl ? 0.65 : 0.45) && S.rng() < 0.5 + 0.5 * (tc.daze - 0.55) / 0.45) return "knockdown";
      }
      return "snap";
    }
    if (zone === "liver" || zone === "body") {
      tc.wind += F * (pl ? (zone === "liver" ? 0.24 : 0.14) : (zone === "liver" ? 0.55 : 0.32));
      // a body shot takes the breath: the stamina goes with it
      const tf = c && c._vfS;
      if (tf && tf.stam != null) tf.stam = Math.max(0, tf.stam - F * 0.12);
      if (!kdBlocked && (tc.wind >= (pl ? 1.3 : 1) || (!pl && zone === "liver" && F >= 0.85))) { tc.wind = pl ? 0.25 : 0.45; return "liver"; }
      return "fold";
    }
    if (zone === "legs") {
      tc.legs += F * (pl ? 0.18 : 0.40);
      if (!kdBlocked && tc.legs >= (pl ? 1.3 : 1)) { tc.legs = pl ? 0.25 : 0.5; return "kneel"; }
      return "buckle";
    }
    return "stagger";
  }
  /* A SHIELD PUTS A MAN BACK, OR DOWN. At a run it bowls him over; into his face with the edge it is any hard blow
     there; its face shoves him two steps, or over if he is light on his feet. */
  function bashAnswer(S, c, tc, zone, F, res) {
    const pl = isPlayer(c), safe = pl && CBZ.player && (CBZ.player._kdGrace || 0) > 0;
    if (S.kind === "shieldDrop") return bodyAnswer(S, c, tc, zone, F, res);
    if (S.kind === "shieldEdge" && (zone === "jaw" || zone === "head")) { const r = bodyAnswer(S, c, tc, "jaw", F * 0.92, res); return r === "snap" && F > 1.0 && !safe && !pl ? "knockdown" : r; }
    const need = S.kind === "shieldCharge" ? 0.55 : pl ? 1.15 : 0.96;
    tc.wind += F * (pl ? 0.10 : 0.22);
    return F >= need && !safe ? "knockdown" : "stagger";
  }
  /* WHOM THE SHEET MEETS: everybody who stands before its face as it goes out, not one man at one point. In its
     own frame: a man's chest, belly and head against the breadth and height of it. */
  const _shM = new THREE.Matrix4(), _shP = new THREE.Vector3(), _shW = new THREE.Vector3();
  function shieldContact(S, ch, MP) {
    const H = shieldOf(ch), drv = MP.drive(S.p); if (!H || drv < 0.22 || S.p > 0.60) return;
    const K = H.K, drop = S.kind === "shieldDrop", o = S.opts;
    if (S.met === null && o.onWorld && S.p >= MP.BEAT.impact) { S.met = []; o.onWorld(S); if (!S.on) return; }      // (nobody there: a window, a car's glass)
    if (S.tgt) CAND.push(S.tgt); else if (o.candidates) { try { o.candidates(CAND); if (drop && o.floor) o.floor(CAND); } catch (e) { CAND.length = 0; } }
    if (S.aimT && CAND.indexOf(S.aimT) < 0) CAND.push(S.aimT);
    if (!CAND.length) return;
    const list = CAND.slice(); CAND.length = 0;                  // (onLand may ask for candidates of its own)
    H.obj.updateWorldMatrix(true, false); _shM.copy(H.obj.matrixWorld).invert();
    for (const c of list) {
      if (c === S.att || (S.met && S.met.indexOf(c) >= 0)) continue; const B = bod(c); if (!B || !B.ch || !B.pos || B.dead() || B.down() !== drop) continue;
      const bx = B.pos.x - S.Ba.pos.x, bz = B.pos.z - S.Ba.pos.z; if (bx * bx + bz * bz > 4.4) continue;
      const Z = zonesOf(B.ch); let zone = null, best = 9;
      const his = shieldOf(B.ch), yaw = B.yaw(), l = Math.hypot(bx, bz) || 1, faced = !!(his && his.up > 0.4 && -(bx * Math.sin(yaw) + bz * Math.cos(yaw)) / l > 0.3);
      if (faced && !drop) {                                      // sheet against sheet: they meet between the two of them
        his.obj.updateWorldMatrix(true, false); _shW.setFromMatrixPosition(his.obj.matrixWorld); _shP.copy(_shW).applyMatrix4(_shM);
        if (Math.abs(_shP.x) > (K.w + his.K.w) / 2 - 0.04 || Math.abs(_shP.y) > (K.h + his.K.h) / 2 - 0.05 || _shP.z > 0.13 || _shP.z < -0.45) continue; zone = "body";
      } else for (let i = 0; i < 4; i++) {
        const q = i === 0 ? Z.belly.c : i === 1 ? Z.cA : i === 2 ? Z.jaw.c : Z.cB, r = i === 2 ? Z.jaw.r : Z.chestR; if (!q) continue;
        _shP.copy(q).applyMatrix4(_shM); if (drop) { _shP.y += K.h / 2; if (Math.abs(_shP.x) > K.w / 2 + 0.15 || Math.abs(_shP.y) > 0.26 || Math.abs(_shP.z) > 0.42) continue; }
        else if (Math.abs(_shP.x) > K.w / 2 + r * 0.7 || Math.abs(_shP.y) > K.h / 2 + r * 0.7 || _shP.z > r + 0.05 || _shP.z < -0.30) continue;
        const v = Math.abs(_shP.x) + Math.abs(_shP.y) * 0.4 - (S.kind === "shieldEdge" && i === 2 ? 1 : 0) + (i === 2 && S.kind !== "shieldEdge" && S.kind !== "shieldSweep" ? 0.6 : 0);
        if (v < best) { best = v; zone = i === 2 ? "jaw" : "body"; _shW.copy(q); _shW.x -= bx * 0.10; _shW.z -= bz * 0.10; }
      }
      if (!zone) continue;
      if (walled(S.Ba.pos.x, (S.Ba.pos.y || 0) + 1.15, S.Ba.pos.z, _shW.x, _shW.y, _shW.z)) continue;
      S.sheet = faced ? { s: 0, y: 0.1 } : null;
      (S.met || (S.met = [])).push(c); resolveOn(S, c, zone, _shW, !!S.sheet); S.sheet = null;
      if (!S.on) return;
      if (CBZ.riotShield.landed) CBZ.riotShield.landed(H, S, c, _shW);
    }
  }
  function whiff(S) {
    if (S.whiffed || S.landed) return;
    if (S.wall && S.p < 0.6) return;                                    // (nobody, but it does not go past: there is a wall there)
    S.whiffed = true;
    const res = S.res;
    res.landed = false; res.blocked = false; res.zone = null; res.reaction = "none";
    const T = S.aimT;
    const Bt = T ? bod(T) : null;
    res.target = T || null;
    res.slipped = !!(Bt && Bt.ch && Bt.ch.dodgeT > 0);
    offBalance(S);
    if (S.opts.onWhiff) S.opts.onWhiff(res);
  }
  /* A BIG ONE THAT MEETS NOTHING TAKES HIM WITH IT: past where the man was, onto
     the far foot, wide open until he has his feet under him again. A jab costs
     nothing; what the other man did about it (slipped it) costs a little more. */
  const WILD = { cross: 0.7, hook: 0.85, overhand: 1, upper: 0.55, bodyStraight: 0.55, body: 0.7, bat: 1, butt: 0.7, slash: 0.4, elbow: 0.45 };
  function offBalance(S) {
    const ch = S.Ba && S.Ba.ch, wild = WILD[S.kind];
    if (!ch || !wild || S.kick || S.level === "ground" || S.opts.lunge === false) return;
    const gas = clamp01(ch.winded || 0), k = Math.min(1.25, wild * (0.7 + 0.35 * gas) * (S.heavy ? 1.2 : 1) * (S.res.slipped ? 1.15 : 0.9));
    const ob = ch.offBal || (ch.offBal = { on: false, t: 0, dur: 0.6, k: 0, side: 1 });
    ob.on = true; ob.t = 0; ob.dur = 0.42 + 0.30 * k; ob.k = k; ob.side = S.arm === "l" ? 1 : -1;
    const oc = condOf(S.att);
    oc.openT = Math.max(oc.openT, 0.22 + 0.25 * k);
    if (k < 0.5 || (ch.footStep && ch.footStep.on)) return;
    const yaw = S.Ba.yaw(), side = ob.side * 0.45, dx = Math.sin(yaw) - Math.cos(yaw) * side, dz = Math.cos(yaw) + Math.sin(yaw) * side;
    S.lunge.D = 0;                                                      // (his step in is over: this one is another, not that one again)
    stepAlong(S.att, S.Ba, ch, dx, dz, 0.10 + 0.16 * k, 0.36);
  }

  /* ============================================================
     THE PASS (order 86): after every rig is posed, before reactions (89),
     grapple's late write (90) and CORE's holds (91).
     ============================================================ */
  const TURN_RATE = 7.5;   // rad/s: a man pivoting to face someone (60 degrees in 0.14 s)
  const moves = [];     // root motion riding a rig's footStep: { a, B, ch, D, dx, dz, last, on }
  let clock = 0;        // this pass's own seconds (the shot load bleeds on it)
  const falls = [];     // fallen actors whose ko timer the rig's get-up follows
  function update(dt) {
    frameN++;
    clock += dt;
    if (!conds.length && !shotQ.length && !live.length && !moves.length && !falls.length && !reels.length && !mounts.length && !sways.length) return;
    decayConds(dt);
    const MP = MPf();
    if (!MP) return;
    for (let i = 0; i < shotQ.length; i++) resolveShot(shotQ[i], MP);
    shotQ.length = 0;
    stepReels();
    if (sways.length) stepSways(dt);
    stepMounts(dt);
    for (let i = live.length - 1; i >= 0; i--) {
      const S = live[i];
      if (!S.on) { live.splice(i, 1); continue; }
      stepStrike(S, dt, MP);
    }
    for (let i = moves.length - 1; i >= 0; i--) {
      const m = moves[i];
      const fs = m.ch && m.ch.footStep;
      if (!fs || m.fs !== fs.gen || gone(m.ch)) { moves.splice(i, 1); continue; }
      const sr = MP.stepRoot(m.ch), dd = sr - m.last;
      m.last = sr;
      if (dd > 0) moveBy(m.B, m.dx * m.D * dd, m.dz * m.D * dd);
      if (!fs.on) moves.splice(i, 1);
    }
    for (let i = falls.length - 1; i >= 0; i--) {
      const F = falls[i], ch = F.B.ch, f = ch && ch.fall;
      if (!f || !f.on || F.a.dead || gone(ch)) {
        // he is back on his feet: a ko timer only this pass was counting ends
        // with the get-up (left over, it kept him "down" for good: B.down()
        // true, never hit again, his fighter never ticking)
        if (F.counted && !F.a.dead && F.a.ko > 0 && F.a.ko === F.lastKo) F.a.ko = 0;
        falls.splice(i, 1); continue;
      }
      if (F.B.isPlayer) continue;
      // When bodyfall.js owns this body (e.g. death or body.knockdown), never
      // snap its root back against bodyfall's wall/doorway clearance.
      const bfOwned = !!(F.a._bf && F.a._bf.on);
      /* A BODY ON THE FLOOR STAYS WHERE IT FELL. A host whose own steering
         does not know about knockdowns (games/battle.html walks every man at
         his m.target each frame) slid a knocked-out man along the sand. The
         fall's own root motion (moves), a verb that is moving him (a drag,
         a carry), and wall/doorway unwall clearance are allowed to move him. */
      const fp = F.B.pos;
      if (fp && !bfOwned) {
        let rooted = false;
        for (let k = 0; k < moves.length; k++) if (moves[k].a === F.a) { rooted = true; break; }
        // (a man dragging himself along the floor, systems/bodyfall.js drag, is moving himself)
        if (rooted || F.px == null || F.a._dragT > 0 || (typeof V.held === "function" && V.held(F.a))) { F.px = fp.x; F.pz = fp.z; }
        else {
          const ex = F.px - fp.x, ez = F.pz - fp.z;
          if (ex * ex + ez * ez > 4) { F.px = fp.x; F.pz = fp.z; }          // moved on purpose (a respawn, a teleport)
          else if (ex || ez) { fp.x = F.px; fp.z = F.pz; const g = F.B.ch && F.B.ch.group; if (g && g.position !== fp) { g.position.x = F.px; g.position.z = F.pz; } }
        }
        // Standalone melee/shove/tackle knockdowns still collide their head & limbs
        // against buildings, walls, and doorways instead of clipping straight through.
        // (Twenty-two places on him are measured against every wall and car about, thirty times a second:
        // whoever lies there and has not been moved by it the last time is asked five times a second, and an arm a wall
        // has folded stays folded.)
        if (CBZ.bodyFall && CBZ.bodyFall.unwall && ch && ch.group && (CBZ.collide || CBZ.sweepCircle)) {
          const yaw = ch.group.rotation.y;
          if (f.phase === "down" && F.clearT > 0 && Math.abs(F.cx - fp.x) + Math.abs(F.cz - fp.z) < 0.002 && Math.abs(F.cyaw - yaw) < 0.02) {
            F.clearT -= dt;
            if (F.arms & 1) CBZ.bodyFall.tuck(ch, "L", 0.85); if (F.arms & 2) CBZ.bodyFall.tuck(ch, "R", 0.85);
          }
          else {
            if (CBZ.bodyFall.unwall(ch, ch.group, fp, dt)) {
              F.px = fp.x; F.pz = fp.z;
              if (ch.group.position !== fp) { ch.group.position.x = fp.x; ch.group.position.z = fp.z; }
            }
            // (nor is a wall he rests against asked every step when he lies far off)
            const eye = CBZ.camera && CBZ.camera.position, far = !!eye && (fp.x - eye.x) * (fp.x - eye.x) + (fp.z - eye.z) * (fp.z - eye.z) > 900;
            F.clearT = f.phase === "down" && (far || !CBZ.bodyFall.unwall.touched) ? 0.2 + (F.gt || 0) % 0.07 : 0; F.arms = CBZ.bodyFall.unwall.arms; F.cx = fp.x; F.cz = fp.z; F.cyaw = ch.group.rotation.y;
          }
        }
      } else if (fp && bfOwned) {
        F.px = fp.x; F.pz = fp.z;
      }
      if (F.noKo) continue;
      // the brain is off while he is down (a.ko); the rig stands up in time
      // for it to come back on. A body whose ko nobody counts down (a mode
      // without a ko brain) gets it counted here.
      let ko = F.a.ko || 0;
      if (ko > 0 && ko === F.lastKo) { ko = Math.max(0, ko - dt); F.a.ko = ko; F.counted = true; }
      F.lastKo = ko;
      if (f.phase === "fall" || f.phase === "down") f.hold = ko > F.gt + 0.05;
      // (PINNED: a man with a rider on him, or stepping across him, stays down until the rider is off.
      // He used to sit up and rise THROUGH the man kneeling on him: a trunk in a trunk, an arm at the rider's thigh.)
      if (ridden(F.a)) f.hold = true;
      if (f.phase === "down" && !f.hold) MP.getUp(ch);
    }
  }
  V.strikeUpdate = update;
  function stepStrike(S, dt, MP) {
    const Ba = S.Ba, ch = Ba && Ba.ch;
    S.t += dt;
    if (!Ba || Ba.dead() || Ba.down()) { finish(S, true); return; }
    // the rig's own clock (hitstop stops it); a rig nobody animates is
    // clocked here and resolved by distance at the beat
    let clockT;
    if (ch) {
      const kindOk = S.kick ? ch.kickT > -1 : ch.punchKind === S.kind;
      clockT = S.kick ? ch.kickT : ch.punchT;
      if (!kindOk) { whiff(S); finish(S); return; }
      if (clockT === S.lastPT && !(ch.freezeT > 0)) {
        S.stall += dt;
        if (S.stall > 0.06) { clockT -= dt; if (S.kick) ch.kickT = clockT; else ch.punchT = clockT; }
      } else S.stall = 0;
      S.lastPT = clockT;
    } else clockT = S.dur - S.t;
    const p = clamp01(1 - Math.max(0, clockT) / S.dur);
    S.p = p;
    // ---- the step in ----
    if (S.lunge.D > 0 && ch && ch.footStep) {
      const sr = MP.stepRoot(ch), dd = sr - S.lunge.last;
      S.lunge.last = sr;
      if (dd > 0) moveBy(Ba, S.lunge.dx * S.lunge.D * dd, S.lunge.dz * S.lunge.D * dd);
    }
    // ---- the turn to face him (see V.strike): a pivot's rate, until the blow has gone ----
    if (S.turn && ch && ch.group) {
      let want = S.faceYaw;
      const Tt = S.aimT, Btt = Tt ? bod(Tt) : null;
      const tq = S.level === "floor" && S.hasAim ? S.aim : (S.opts.aimAt || (Btt && Btt.pos));
      if (tq && Ba.pos) {
        const tdx = tq.x - Ba.pos.x, tdz = tq.z - Ba.pos.z;
        if (tdx * tdx + tdz * tdz > 0.01) want = Math.atan2(tdx, tdz);
      }
      if (want == null || p >= (S.kick ? MP.kickImpactP : MP.BEAT.impact) || S.landed) S.turn = 0;
      else {
        const cur = ch.group.rotation.y;
        let dy = (want - cur) % TAU;
        if (dy > Math.PI) dy -= TAU; else if (dy < -Math.PI) dy += TAU;
        const stp = TURN_RATE * dt;
        if (Math.abs(dy) <= stp) { Ba.face(want, 1); if (!tq) S.turn = 0; }
        else Ba.face(cur + (dy > 0 ? stp : -stp), 1);
      }
    }
    // ---- the aim: tracked through the wind-up, committed on the drive ----
    const T = S.aimT;
    if (T && ch && !S.landed) {
      const Bt = bod(T), tch = Bt && Bt.ch;
      if (tch && (!Bt.dead() || S.level === "floor")) {
        if (!S.aimLocked) {
          const Z = zonesOf(tch);
          if (S.opts.aimV) S.aim.copy(S.opts.aimV); else aimPoint(Z, S.level, S.kind, S.arm, Ba.pos, S.aim);
          // an untrained hand does not go exactly where it was sent
          if (S.ex || S.ey) {
            const lx = S.aim.x - Ba.pos.x, lz = S.aim.z - Ba.pos.z, ll = Math.hypot(lx, lz) || 1;
            S.aim.x += (-lz / ll) * S.ex; S.aim.z += (lx / ll) * S.ex; S.aim.y += S.ey;
          }
          S.hasAim = true;
          // a punch commits when it launches: whatever the head does after this, the fist goes where it was
          if (p >= (S.kick ? 0.20 : 0.12) && !S.opts.aimV) S.aimLocked = true;
        }
        if (S.kick) ch.kickAim = S.kind === "knee" ? null : S.aim; else ch.punchAim = S.aim;
      }
    }
    // ---- contact ----
    const pLo = S.kick ? 0.24 : 0.18, pHi = S.kick ? 0.74 : 0.66;
    const beatP = S.kick ? MP.kickImpactP : MP.BEAT.impact;
    if (S.opts.onBeat) {
      // the caller resolves this one on the blow's beat (a body with no human
      // rig to meet — an animal, a remote player — or a man on the ground)
      if (!S.beat && p >= beatP) { S.beat = true; S.landed = true; S.opts.onBeat(S); }
    } else if (isShield(S.kind) && ch) {
      if (!S.whiffed) shieldContact(S, ch, MP);
    } else if (!S.landed && !S.whiffed && p >= pLo && p <= pHi) {
      // a mark with no human rig (a gorilla, a bear) has no zones for the
      // fist to find: contact() would whiff every blow, so 100 men punching a
      // silverback never landed one. It is met on the beat, by distance.
      if (ch && !riglessMark(S)) contact(S, ch, MP);
      else if (p >= beatP) virtualContact(S);
    }
    if (S.wall && !S.landed && !S.whiffed && ch) { wallContact(S, ch, MP, beatP); if (!S.on) return; }
    if (!S.landed && !S.whiffed && p > pHi) whiff(S);
    if (clockT <= 0 || p >= 1) finish(S);
  }
  const _shA = new THREE.Vector3();
  function testTarget(S, c, P, r) {
    if (!c || c === S.att) return null;
    const B = bod(c);
    if (!B || !B.ch || !B.pos || B.dead() || B.down()) return null;
    const dx = P.x - B.pos.x, dz = P.z - B.pos.z;
    if (dx * dx + dz * dz > 1.44) return null;
    S._hd = 0; S._hOn = false;
    const Z = zonesOf(B.ch);
    // a riot shield is in the way of it: from his chest to where his fist, his boot, his bat is now
    const tch = B.ch, sh = shieldOf(tch);
    if (sh && S.Ba && S.Ba.pos) {
      _shA.set(S.Ba.pos.x, P.y * 0.6 + ((S.Ba.pos.y || 0) + 1.2) * 0.4, S.Ba.pos.z); const h = CBZ.riotShield.meets(sh, _shA, P, r);
      if (h && h.front) { const l = _shA.distanceTo(P); S.sheet = { s: h.s, y: h.y }; S._hOn = true; S._hd = Math.max(0, l - h.t); S._hnx = h.normal.x; S._hny = h.normal.y; S._hnz = h.normal.z; S._hsx = h.point.x; S._hsy = h.point.y; S._hsz = h.point.z; return "block"; }
    }
    // a raised guard takes it on the forearms
    const guarding = (tch.blockK || 0) > 0.55;
    /* THE STANCE IS A GUARD TOO. A man squared up carries his fists at his
       eyes and his jaw with the elbows in: a blow that runs into those
       forearms is taken on them whether or not he "blocked". Only the real
       arms decide (forearmTouch on the live rig) — a hand that is out
       throwing, a guard sagging off a gassed man (the pose drops it), a
       head still snapping from the last one, are all open. */
    const stance = !guarding && tch.fightStance && (tch._mK || 0) > 0.6 && !(tch.punchT > 0) && !(tch.kickT > 0) && !(tch.dodgeT > 0) &&
      !(tch.hitReact && tch.hitReact.on && tch.hitReact.t < 0.35) && !((tch.winded || 0) > 0.7);
    /* THE BLOW MEETS THE PART IT TOUCHES (systems/humancontact.js
       CBZ.bodyParts: his drawn limbs, trunk and head as posed this frame).
       It used to be tested against zone spheres that are not his surface
       (the belly's stood 7 cm proud of his shirt, nothing at all covered an
       arm that was not "guarding") once a frame, so a fist moving 12 cm a
       frame was found up to 12 cm inside him and stopped THERE. The part
       says what was touched, how deep, and the surface point; contact()
       backs the limb out to that surface. The zones only NAME the result
       now (chin or skull, liver or ribs). An arm in the way is met first:
       it is a block if he is guarding, and a blow on the arm if he is not. */
    const BP = CBZ.bodyParts;
    let zone;
    if (BP && BP.strikeHit) {
      // (the whole striking segment, not only its point: a round kick's foot
      // wrapping round his guard, a forearm crossing a forearm, are contacts)
      const h = BP.strikeHit(tch, S.Ba && S.Ba.ch, strikeSegs(S), P.x, P.y, P.z, r, HIT_SKIN);
      if (!h) return null;
      const pi = h.part;
      _w.set(h.sx, h.sy, h.sz);
      if (pi === 2) { const jr = Z.jaw.r + r; zone = _w.distanceToSquared(Z.jaw.c) <= 2.1 * jr * jr ? "jaw" : "head"; }
      else if (pi <= 1) { const lr = Z.liver.r + r; zone = _w.distanceToSquared(Z.liver.c) <= lr * lr ? "liver" : "body"; }
      else if (pi <= 6) {
        if (S.level === "legs") { _legSide = pi <= 4 ? "L" : "R"; zone = "legs"; }       // a hand hanging by the thigh: the kick goes on into the leg
        else zone = guarding || (stance && S.level === "head") ? "block" : "body";
      }
      else { _legSide = (pi === 7 || pi === 8 || pi === 11) ? "L" : "R"; zone = "legs"; }
      S._hOn = true; S._hd = Math.max(0, h.depth); S._hnx = h.nx; S._hny = h.ny; S._hnz = h.nz; S._hsx = h.sx; S._hsy = h.sy; S._hsz = h.sz;
      if (zone === "block") return zone;
    } else {
      // (a page without the part solver: the old spheres)
      if ((guarding || (stance && S.level === "head")) && S.level !== "legs" && forearmTouch(Z, P, r)) return "block";
      zone = hitZone(Z, P, r, S.level === "legs");
    }
    // a head moving off the line that the fist only finds at the rim of the
    // skull: it slides off — that is what a slip is
    if (zone === "head" && tch.dodgeT > 0) {
      const lim = 0.78 * (Z.head.r + r);
      if (P.distanceToSquared(Z.head.c) > lim * lim) return null;
    }
    return zone;
  }
  const _el = new THREE.Vector3();
  // the attacker's own parts that carry this blow (systems/humancontact.js
  // PART order: 3/5 upper arms, 4/6 forearm + fist, 7/9 thighs, 8/10 shins,
  // 11/12 feet, 2 head; the first of each pair is his left)
  function strikeSegs(S) {
    if (S.far) return 0;                    // (what he holds meets him, not the arm behind it)
    const L = S.arm === "l";
    switch (S.kind) {
      case "front": case "stomp": return 1 << (L ? 11 : 12);
      case "round": case "low": case "soccer": return (1 << (L ? 8 : 10)) | (1 << (L ? 11 : 12));
      case "knee": return 1 << (L ? 7 : 9);
      case "headbutt": return 4;
      case "elbow": case "gnpElbow": return (1 << (L ? 3 : 5)) | (1 << (L ? 4 : 6));
      case "shove": return (1 << 4) | (1 << 6);
      default: return 1 << (L ? 4 : 6);
    }
  }
  const _sv = new THREE.Vector3(), _half = new THREE.Vector3(), _w3 = new THREE.Vector3(), lerp = (a, b, k) => a + (b - a) * k;
  let _hitC = null;
  // whom a point of radius r touches: the man it is meant for, else anybody else the swing passes through (CAND). -> the zone, and he is _hitC
  function testAt(S, P, r) {
    let z = null;
    if (S.tgt) { z = testTarget(S, S.tgt, P, r); _hitC = S.tgt; return z; }
    if (S.aimT && (z = testTarget(S, S.aimT, P, r))) { _hitC = S.aimT; return z; }
    for (let i = 0; i < CAND.length; i++) if ((z = testTarget(S, CAND[i], P, r))) { _hitC = CAND[i]; return z; }
    return null;
  }
  const HIT_SKIN = 0.015;   // m: how near a surface counts as touching it (the limb is backed out by the same)
  function contact(S, ch, MP) {
    // the weapon meets him, not the hand (the point goes in to the hilt: what meets him is a hand short of it)
    const far = !!S.wrow && !S.kick && S.arm !== "l" && !!CBZ.carry && CBZ.carry.along(ch, S.kind === "stab" && S.wrow.tip ? S.wrow.tip - 0.03 : S.wrow.len, _v);
    S.far = far;
    if (!far) MP.strikePoint(ch, S.kind, S.arm, _v);
    const drv = S.kick ? (MP.kickDrive ? MP.kickDrive(S.p) : 1) : MP.drive(S.p);
    S._hd = 0; S._hOn = false;
    let r = FIST_R * (scaleOf(ch) / 0.7) * (S.kick ? 1.3 : 1);
    if (far) r = S.wrow.r;
    else if (S.wrow && !S.kick && S.wrow.len > 0) {
      // (nothing drawn in the fist: the point is carried out along the forearm by its length)
      const low = S.arm === "l" ? ch.low && ch.low.la : ch.low && ch.low.ra;
      if (low) {
        low.getWorldPosition(_el);
        _w.subVectors(_v, _el);
        const l = _w.length();
        if (l > 1e-4) _v.addScaledVector(_w, S.wrow.len * (scaleOf(ch) / 0.7) / l);
      }
      r = Math.max(r, S.wrow.r);
    }
    let hit = null, zone = null, met = 1;
    if (!S.tgt && S.opts.candidates && !CAND.length) { try { S.opts.candidates(CAND); } catch (e) { CAND.length = 0; } }
    /* THE END OF A CLUB COVERS THE WIDTH OF A HEAD BETWEEN TWO FRAMES. The way it came since the last one is
       walked in steps no wider than a hand, and half way down it too, for the man who is nearer than that. */
    const swept = far && S.pvOk && drv > S.pd && !!CBZ.bodyParts, n = swept ? Math.min(8, Math.ceil(Math.hypot(_v.x - S.pvx, _v.y - S.pvy, _v.z - S.pvz) / 0.07)) || 1 : 1;
    if (far) CBZ.carry.along(ch, S.wrow.len * 0.5, _half);
    _sv.copy(_v);
    for (let i = 1; !hit && i <= n; i++) {
      const f = met = i / n;
      if (n > 1) _v.set(lerp(S.pvx, _sv.x, f), lerp(S.pvy, _sv.y, f), lerp(S.pvz, _sv.z, f));
      if ((zone = testAt(S, _v, r))) hit = _hitC;
      else if (swept && S.kind !== "stab") { _w3.set(lerp(S.phx, _half.x, f), lerp(S.phy, _half.y, f), lerp(S.phz, _half.z, f)); if ((zone = testAt(S, _w3, r))) { hit = _hitC; _v.copy(_w3); } }
    }
    CAND.length = 0;
    if (far) { S.phx = _half.x; S.phy = _half.y; S.phz = _half.z; }
    if (!hit) { S.pvx = _v.x; S.pvy = _v.y; S.pvz = _v.z; S.pd = drv; S.pvOk = true; return; }
    /* IT STOPS AT HIS SURFACE. The limb is found S._hd inside the part on
       this frame; last frame it was outside, at drive S.pd. How far the
       striking point moves per unit of drive is known from those two
       frames, so the drive at which it first touched is solved, and that is
       where the limb is held (meleeposes: _mLandD / _mKLandE). The point
       the blow is resolved at is the point on his surface. (This frame's
       pose is put right by the part pass, which pushes the hand or foot
       out and re-solves the limb.) */
    let landD = -1;
    if (swept && S.kind !== "stab") { landD = Math.max(S.pd, S.pd + (drv - S.pd) * (met - 0.5 / n)); if (S._hOn) _v.set(S._hsx, S._hsy, S._hsz); }
    else if (S._hOn) {
      if (S._hd > 0 && S.pvOk && drv > S.pd + 1e-4) {
        const sp = Math.hypot(_v.x - S.pvx, _v.y - S.pvy, _v.z - S.pvz) / (drv - S.pd);
        if (sp > 1e-3) landD = Math.max(S.pd, drv - S._hd / sp);
      }
      _v.set(S._hsx, S._hsy, S._hsz);
    }
    // nothing lands through a wall
    const ap = S.Ba.pos;
    if (!S.walled && walled(ap.x, (ap.y || 0) + 1.15, ap.z, _v.x, _v.y, _v.z)) { S.walled = true; whiff(S); return; }
    let blocked = zone === "block";
    if (!blocked) S.sheet = null;
    const Bt = bod(hit), tch = Bt.ch;
    if (blocked) zone = S.level === "body" ? "body" : "head";
    else if ((zone === "jaw" || zone === "head" || S.kind === "stab") && tch && (tch.blockK || 0) > 0.55) {   // (a low thrust is swept aside by the same forearms)
      // a high guard covers the head from the front even where the forearm test missed
      const yaw = Bt.yaw(), fx = Math.sin(yaw), fz = Math.cos(yaw);
      const ax = ap.x - Bt.pos.x, az = ap.z - Bt.pos.z, al = Math.hypot(ax, az) || 1;
      if ((ax * fx + az * fz) / al > 0.2) blocked = true;
    }
    resolveOn(S, hit, zone, _v, blocked);
    if (S._hOn && S.landed && CBZ.bodyParts) {
      if (landD >= 0) { if (S.kick) ch._mKLandE = landD; else { ch._mLandD = landD; if (swept && MP.meet) MP.meet(ch, landD); } }
      CBZ.bodyParts.count("strike");
    }
  }
  function riglessMark(S) {
    const T = S.aimT;
    if (!T) return false;
    const B = bod(T);
    return !!(B && B.pos && !B.ch);
  }
  // no rig posed (far, culled), or a mark with none: the beat decides by distance
  function virtualContact(S) {
    const T = S.aimT;
    if (!T) { whiff(S); return; }
    const Bt = bod(T);
    if (!Bt || !Bt.pos || Bt.dead() || Bt.down()) { whiff(S); return; }
    const ap = S.Ba.pos;
    const d = Math.hypot(Bt.pos.x - ap.x, Bt.pos.z - ap.z);
    // a body wider than a man is reached at its hide, not its middle
    const extra = Bt.ch ? 0 : Math.max(0, (T.rad || 0.45) - 0.45);
    if (d > V.reachOf(S.kind, S.att, S.weapon) + 0.1 + extra) { whiff(S); return; }
    _w.set(Bt.pos.x, (Bt.pos.y || 0) + (S.level === "body" ? 1.0 : S.level === "legs" ? 0.5 : 1.45), Bt.pos.z);
    resolveOn(S, T, S.level === "body" ? "body" : S.level === "legs" ? "legs" : "head", _w, false);
  }

  /* ============================================================
     GUARD / BLOCK / SLIP
     ============================================================ */
  V.guard = function (a, on) {
    const B = bod(a), ch = B && B.ch;
    if (!ch) return false;
    ch.fightStance = !!on;
    if (typeof ch.setHandPose === "function" && !shieldOf(ch)) ch.setHandPose(handFull(ch) ? "l" : "both", on ? "fist" : "relaxed");
    return true;
  };
  V.block = function (a, dur, held) {
    const B = bod(a), ch = B && B.ch;
    if (!ch || B.down()) return false;
    // the moment the hands come UP is what a parry is timed off (a guard
    // already held is not raised again by holding it). held: the hands were
    // up already (a cover rolled by a game, not a read): never a parry.
    if (held) ch.blockAt = -9;
    else if (!(ch.blockT > 0) && !((ch.blockK || 0) > 0.3)) ch.blockAt = clock;
    ch.blockT = Math.max(ch.blockT || 0, dur == null ? 0.5 : dur);
    return true;
  };
  // covered up: the forearms round the skull, bent double (a guard that is past guarding)
  V.cover = function (a, dur) {
    const B = bod(a), ch = B && B.ch;
    if (!ch || B.down()) return false;
    ch.coverT = Math.max(ch.coverT || 0, dur == null ? 0.8 : dur);
    return V.block(a, ch.coverT, true);
  };
  V.slip = function (a, dir, kind) {
    const B = bod(a), ch = B && B.ch;
    if (!ch || B.down()) return false;
    const k = kind === "duck" || kind === "pull" ? kind : "slip";
    ch.dodgeKind = k;
    ch.dodgeDur = k === "duck" ? 0.42 : k === "pull" ? 0.34 : 0.36;
    ch.dodgeT = ch.dodgeDur;
    ch.dodgeDir = dir < 0 ? -1 : 1;
    return true;
  };
  // a footwork step: the feet move and the root follows on the same curve
  V.step = function (a, dx, dz, dist, dur) {
    const B = bod(a);
    if (!B || !B.pos || B.down()) return false;
    return stepAlong(a, B, B.ch, dx, dz, dist == null ? 0.35 : dist, dur || 0.34);
  };
  /* A MAN WHO IS KNOCKED BACK STEPS WHERE THERE IS FLOOR. A stagger, a reel,
     a shove all take their step straight along the blow, and the root goes
     with it: into whoever stands or lies there. The part pass put him back
     out, the next frame of the step put him back in, for the length of the
     step (two or three root pushes a frame, ~280 limb re-solves, 2-7 cm
     left). The step is chosen ONCE, before it is taken: along the blow if
     the place it ends is clear; else turned 30 or 60 degrees to either
     side, the first that is; else a quarter of the length. Clear = not
     nearer than 62 cm to another man than he already is, and nobody lying
     under it. (Feet and root still move on the one curve: nothing is
     corrected mid-step.) */
  const _cs = { dx: 0, dz: 0, D: 0 };
  function clearStep(ch, p, dx, dz, D) {
    _cs.dx = dx; _cs.dz = dz; _cs.D = D;
    const BP = CBZ.bodyParts;
    if (!ch || !p || !BP || !BP.near || !BP.near(ch) || !ch._bpN || !BP.topAt) return _cs;
    const fy = p.y || 0;
    for (let k = 0; k < 6; k++) {
      let ex = dx, ez = dz, dd = D;
      if (k === 5) dd = D * 0.25;
      else if (k > 0) {
        const a = (k & 1 ? 1 : -1) * 0.55 * ((k + 1) >> 1), ca = Math.cos(a), sa = Math.sin(a);
        ex = dx * ca + dz * sa; ez = -dx * sa + dz * ca;
      }
      const qx = p.x + ex * dd, qz = p.z + ez * dd;
      let ok = true;
      for (let n = 0; n < (ch._bpNn || 0) && ok; n++) {
        const o = ch._bpN[n];
        if (!o || !o.group || o.group.visible === false) continue;
        const g = o.group.position;
        const d1 = Math.hypot(qx - g.x, qz - g.z), d0 = Math.hypot(p.x - g.x, p.z - g.z);
        if (d1 < 0.62 && d1 < d0 - 0.01) ok = false;
      }
      if (ok && BP.topAt(ch, qx, qz) > fy + 0.06) ok = false;
      if (ok || k === 5) { _cs.dx = ex; _cs.dz = ez; _cs.D = dd; return _cs; }
    }
    return _cs;
  }
  function stepAlong(a, B, ch, dx, dz, D, dur) {
    const MP = MPf();
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    if (ch && B.pos) { clearStep(ch, B.pos, dx, dz, D); dx = _cs.dx; dz = _cs.dz; D = _cs.D; }
    if (!ch || !MP) { moveBy(B, dx * D, dz * D); return true; }
    const yaw = B.yaw(), c = Math.cos(yaw), s = Math.sin(yaw);
    const lx = dx * c - dz * s, lz = dx * s + dz * c;          // world → his frame
    const sc = scaleOf(ch);
    // the foot on the side of travel moves first
    const lead = Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? "L" : "R") : (lz > 0 ? (MP.leadSide(ch) === "l" ? "L" : "R") : (MP.leadSide(ch) === "l" ? "R" : "L"));
    const fs = MP.startStep(ch, lx * D / sc, lz * D / sc, dur, lead);
    fs.gen = (fs.gen || 0) + 1;
    pushMove(a, B, ch, D, dx, dz, fs.gen);
    return true;
  }
  /* MASS: how much of the attacker goes through the target. bodymass.js
     knows what a body weighs; without it the rig scale cubed stands in. */
  function massOf(a) {
    if (CBZ.bodyMass) { try { const m = CBZ.bodyMass(a); if (m > 0) return m; } catch (e) { /* no profile */ } }
    const B = bod(a), s = B && B.ch ? scaleOf(B.ch) / 0.7 : 1;
    return 80 * s * s * s;
  }
  function massRatio(att, tgt) {
    const r = massOf(att) / massOf(tgt);
    return r < 0.5 ? 0.5 : r > 2 ? 2 : r;
  }
  /* REELING: steps still to take after a blow or a round (one footStep per
     step, the root on the same curve). A second hit ADDS steps to the ones
     he has not taken yet; it never cuts the reel short. */
  const reels = [];
  /* A BODY THAT LEFT THE WORLD LEAVES THESE LISTS. A rig whose group is no
     longer attached to anything (the disaster island's crowd is dropped whole
     at every new match; a pooled actor is parked) never finishes its fall or
     its step: its footStep / fall stay "on" forever, so falls[], moves[] and
     reels[] kept every bot knocked down at a match's end, its rig and brain
     with it, match after match (tools/probes/disaster-leak.mjs: falls[49],
     moves[95] by the seventh match). */
  function gone(ch) { const g = ch && ch.group; return !g || !g.parent; }
  // (behind his gun on one knee, or flat: nobody is knocked along on that)
  function onKnee(ch) { return !!ch && (ch._sKn > 0.3 || ch._proneB > 0.4); }
  function reel(a, B, ch, dx, dz, n, D, dur) {
    if (!(n > 0) || !B || !B.pos || onKnee(ch)) return;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    for (let i = 0; i < reels.length; i++) {
      const r = reels[i];
      if (r.a !== a) continue;
      r.n = Math.min(4, r.n + n);
      const bx = r.dx + dx, bz = r.dz + dz, bl = Math.hypot(bx, bz);
      if (bl > 1e-3) { r.dx = bx / bl; r.dz = bz / bl; }
      if (D > r.D) r.D = D;
      return;
    }
    reels.push({ a, B, ch, n: Math.min(4, n), dx, dz, D, dur });
  }
  function stepReels() {
    for (let i = reels.length - 1; i >= 0; i--) {
      const r = reels[i];
      if (r.B.dead() || r.B.down() || r.n <= 0 || gone(r.ch)) { reels.splice(i, 1); continue; }
      const fs = r.ch && r.ch.footStep;
      if (fs && fs.on) continue;                          // this step is not done
      stepAlong(r.a, r.B, r.ch, r.dx, r.dz, r.D, r.dur);
      r.n--;
    }
  }
  function dropReel(a) { for (let i = reels.length - 1; i >= 0; i--) if (reels[i].a === a) reels.splice(i, 1); }
  function pushMove(a, B, ch, D, dx, dz, gen) {
    for (let i = moves.length - 1; i >= 0; i--) if (moves[i].a === a) moves.splice(i, 1);
    moves.push({ a, B, ch, D, dx, dz, last: 0, fs: gen });
  }

  /* ============================================================
     REACTIONS
     ============================================================ */
  V.react = function (t, o) {
    o = o || EMPTY;
    const B = bod(t), ch = B && B.ch, MP = MPf();
    if (!ch || !MP || B.dead()) return false;
    const zone = o.zone || "head";
    if (zone === "liver" || o.reaction === "liver") return V.knockdown(t, { variant: "liver", dir: o.dir, ko: false, dur: 1.1 });
    const his = strikeOf(t);
    if (his) finish(his, true);
    ch.punchT = 0; ch.kickT = 0;
    const power = o.power == null ? 0.6 : o.power;
    let hr = ch.hitReact;
    if (!hr) hr = ch.hitReact = { on: false, kind: "snap", t: 0, dur: 0.5, lx: 0, lz: -1, side: "L", amt: 1, blow: "straight" };
    const dir = o.dir || null;
    const yaw = B.yaw(), c = Math.cos(yaw), s = Math.sin(yaw);
    const dx = dir ? dir.x : -Math.sin(yaw), dz = dir ? dir.z : -Math.cos(yaw);
    hr.lx = dx * c - dz * s; hr.lz = dx * s + dz * c;
    if (ch._carry && power > 0.35 && !o.still && CBZ.carry) CBZ.carry.spill(ch, { x: dx * power * 1.6, z: dz * power * 1.6 });
    const was = hr.on ? hr.kind : null, wasT = hr.t;
    hr.t = 0; hr.on = true; hr.amt = (0.5 + 0.7 * power) * (o.still ? 0.4 : 1);
    const k = kindOf(o.kind);
    if (o.reaction === "stagger" && zone !== "head" && zone !== "jaw") { hr.kind = "stagger"; hr.dur = 0.7; }
    else if (zone === "jaw" || zone === "head") {
      hr.kind = "snap"; hr.dur = 0.55 + 0.25 * power;
      hr.blow = (k === "hook" || k === "elbow" || k === "round" || k === "overhand") ? "hook" : (k === "upper" || k === "knee" || k === "headbutt") ? "upper" : "straight";
      // a hook turns the head AWAY from the fist: a left hook arrives on his
      // right side and throws his head to his left (+x in his frame)
      if (hr.blow === "hook" && Math.abs(hr.lx) < 0.3) hr.lx = (o.arm === "r" || (!o.arm && k === "overhand")) ? -0.8 : 0.8;
    } else if (zone === "body") { hr.kind = "fold"; hr.dur = 0.8; }
    else if (zone === "legs") { hr.kind = "buckle"; hr.dur = 0.7; hr.side = o.legSide === "R" ? "R" : "L"; }
    else { hr.kind = "stagger"; hr.dur = 0.7; }
    hr.shot = false; hr.tw = 0;
    if (was === "fold" && hr.kind === "fold") hr.t = Math.min(wasT, 0.06);      // (already bent over the last one: he does not stand up to be bent again)
    if (o.still) return true;
    // he holds it after, if his hands are not up for a fight
    if (!ch.fightStance && !(ch._mHold > 0) && power > 0.3 && (hr.kind === "snap" || hr.kind === "fold")) {
      ch.clutchZ = hr.kind === "snap" ? "face" : zone === "body" && Math.abs(hr.lx) > 0.5 ? (hr.lx > 0 ? "r" : "l") : "gut";
      ch.clutchS = hr.lx > 0 ? -1 : 1; ch.clutchT = 0.9 + 1.5 * power; ch.clutchW = 0;
    }
    // a real step to catch the weight: the foot on the side it is thrown to.
    // The heavier the man behind the blow, the further it carries; a heavy
    // shot that staggers him keeps him going for a second step.
    const mass = o.mass > 0 ? o.mass : 1;
    if (o.stagger && B.pos) {
      // (the step goes where there is floor: clearStep; the reaction's own lean stays along the blow)
      clearStep(ch, B.pos, dx, dz, (0.16 + 0.34 * power) * mass);
      const D = _cs.D, sdx = _cs.dx, sdz = _cs.dz;
      const slx = sdx * c - sdz * s, slz = sdx * s + sdz * c;
      const sc = scaleOf(ch);
      const lead = Math.abs(slx) > Math.abs(slz) ? (slx > 0 ? "L" : "R") : (MP.leadSide(ch) === "l" ? "R" : "L");
      const fs = MP.startStep(ch, slx * D / sc, slz * D / sc, 0.38 + 0.12 * power, lead);
      fs.gen = (fs.gen || 0) + 1;
      pushMove(t, B, ch, D, sdx, sdz, fs.gen);
      if ((o.heavy || power >= 0.9) && !B.isPlayer) reel(t, B, ch, sdx, sdz, 1, D * 0.55, 0.32);
    } else if (B.pos && !B.isPlayer && power > 0.3 && !(ch.footStep && ch.footStep.on)) {
      // a clean one that does not stagger him still moves his weight: a short
      // give along the blow, the feet going with it
      stepAlong(t, B, ch, dx, dz, (0.03 + 0.10 * power) * mass, 0.24);
    }
    return true;
  };

  /* THE TASER TAKES HIM DOWN IN ONE PIECE (meleeposes.js shocked()): over his own
     heels or his own toes, whichever way the shot or his run was going, the feet
     where they stood. `o.tased` is how long the current runs, `o.speed` how fast
     he was going when it stopped him. */
  function shockDown(t, o, B, ch, MP, variant, dur) {
    const yaw = B.yaw(), face = variant === "face" ? 1 : -1, dx = Math.sin(yaw) * face, dz = Math.cos(yaw) * face, run = Math.min(1.6, Math.max(0, (o.speed || 0) - 0.8) * 0.3);
    MP.startFall(ch, { variant, side: o.side || (Math.random() < 0.5 ? 1 : -1), ko: false, dur, style: "tased", ride: o.tased });
    dropReel(t);
    const times = MP.fallTimes(variant, "tased");
    if (!B.isPlayer && !o.noKo) t.ko = Math.max(t.ko || 0, times.fall + dur + times.getup);
    for (let i = falls.length - 1; i >= 0; i--) if (falls[i].a === t) falls.splice(i, 1);
    falls.push({ a: t, B, gt: times.getup, noKo: !!o.noKo });
    if (B.pos && MP.shockTravel) {
      const fs = MP.startStep(ch, 0, 0, times.fall + 0.1, "L");
      fs.gen = (fs.gen || 0) + 1; fs.plank = true;
      pushMove(t, B, ch, MP.shockTravel(ch, variant) + run, dx, dz, fs.gen);
    }
    return true;
  }
  V.knockdown = function (t, o) {
    o = o || EMPTY;
    const B = bod(t), ch = B && B.ch, MP = MPf();
    if (!B || B.dead()) return false;
    const his = strikeOf(t);
    if (his) finish(his, true);
    if (!ch || !MP) { if (!B.isPlayer) t.ko = Math.max(t.ko || 0, o.dur || 2.5); return true; }
    if (B.isPlayer) {
      if (!o.force && !o.tased && CBZ.player && (CBZ.player._kdGrace || 0) > 0) return false;
      if (ch && ch.fall && ch.fall.on && ch.fall.phase !== "getup") return true;
    }
    const dur = B.isPlayer && !o.force && !o.tased ? Math.min(o.dur != null ? o.dur : 1.4, 2.2) : (o.dur != null ? o.dur : 2.0);
    const grp = t.group || (ch && ch.group);
    const wasLying = !!(t._propLie || ch.lying || (grp && (CBZ.bodyTipped ? CBZ.bodyTipped(grp) : Math.abs(grp.rotation.z || 0) > 0.9)));
    if (wasLying && !B.isPlayer) {
      const dir0 = o.dir || null;
      if (CBZ.body && CBZ.body.knockdown) {
        // Arm grapple + bodyFall together so grapple owns BF.tick and peds.js
        // never runs animChar / refundSeatSolve over the lying collapse pose.
        CBZ.body.knockdown(t, { dir: dir0, force: 1, t: dur });
      } else if (CBZ.bodyFall && CBZ.bodyFall.start) {
        CBZ.bodyFall.start(t, {
          alreadyLying: true,
          dirX: dir0 ? dir0.x : 0, dirZ: dir0 ? dir0.z : 0,
          ko: o.ko !== false, hold: false, dur: dur, dead: false,
        });
      }
      dropReel(t);
      const times0 = MP.fallTimes("back");
      if (!o.noKo) t.ko = Math.max(t.ko || 0, dur + times0.getup);
      for (let i = falls.length - 1; i >= 0; i--) if (falls[i].a === t) falls.splice(i, 1);
      falls.push({ a: t, B, gt: times0.getup, noKo: !!o.noKo });
      return true;
    }
    const yaw = B.yaw(), c = Math.cos(yaw), s = Math.sin(yaw);
    const dir = o.dir || null;
    const dx = dir ? dir.x : -Math.sin(yaw), dz = dir ? dir.z : -Math.cos(yaw);
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    // pushed back → on his back; hit from behind → on his face
    const variant = o.variant || (lz > 0.35 ? "face" : "back");
    if (o.tased) return shockDown(t, o, B, ch, MP, variant, dur);
    const bl = variant === "back" && !o.variant && MP.blowFall ? MP.blowFall(ch) : null;
    const side = o.side || (bl ? bl.side : lx >= 0 ? 1 : -1);
    const knee = ch.fall && ch.fall.on && (ch.fall.phase === "getup" || ch.fall.variant === "kneel" || ch.fall.variant === "liver");
    const style = bl ? bl.style : knee && variant === "back" ? "tip" : "";
    MP.startFall(ch, { variant, side, ko: o.ko !== false, dur, style });
    if (CBZ.bodyFall && CBZ.bodyFall.mindStep) CBZ.bodyFall.mindStep(B.isPlayer ? CBZ.player : t, ch, dx * 0.6, dz * 0.6);      // (on a stair he does not lie on the air)
    dropReel(t);
    const times = MP.fallTimes(variant, style);
    // noKo: a mode whose brain reads a.ko as something else (gun game: a KO
    // is a kill; warlord and survival have no ko brain) — the rig's own fall
    // clock holds him down instead
    if (!B.isPlayer && !o.noKo) t.ko = Math.max(t.ko || 0, times.fall + (times.delay || 0) + dur + times.getup);
    for (let i = falls.length - 1; i >= 0; i--) if (falls[i].a === t) falls.splice(i, 1);
    falls.push({ a: t, B, gt: times.getup, noKo: !!o.noKo });
    // the body goes down along the BLOW (a strike passes its power; a body
    // set down or dropped by another verb falls where it is)
    if (variant !== "liver" && variant !== "kneel" && B.pos && o.power != null) {
      // o.travel (m): the ground his momentum carries him over as he goes down
      // (a man run into at a sprint is driven back, he does not drop on the spot)
      const D = o.travel > 0 ? o.travel : 0.15 + 0.25 * (o.power == null ? 0.7 : o.power);
      const fs = MP.startStep(ch, 0, 0, o.travel > 0.6 ? 0.6 : 0.45, "L");
      fs.gen = (fs.gen || 0) + 1;
      fs.x = 0; fs.z = 0;           // the feet go with the body (the fall owns the legs)
      pushMove(t, B, ch, D, dx, dz, fs.gen);
    }
    return true;
  };
  V.getUp = function (t) {
    const B = bod(t), ch = B && B.ch, MP = MPf();
    if (!ch || !MP) return false;
    if (!B.isPlayer) {
      const f = ch.fall;
      if (f && f.on) t.ko = Math.min(t.ko || 0, MP.fallTimes(f.variant).getup);
    }
    return MP.getUp(ch);
  };

  /* ============================================================
     SHOT: what a round does to a man it did not kill.

     Before this a surviving hit was CBZ.body.hit: a knockback SLIDE of the
     root (the feet skated), a random spring kick into every limb (legs
     splayed sideways, the torso rolled), a shoulder twist from reactions.js
     of up to 45 degrees on a torso that pivots at the feet, and in the
     prison a CBZ.knockback that teleported him a metre. Together that was
     the "one foot stuck, spinning round it" the owner filmed. A bullet is
     a push along its line and a hurt body part, and the man keeps his feet
     under him with real steps:

       · WHERE: the zone comes off his live rig at the hit point (head,
         torso, either arm, either leg).
       · HOW HARD: caliber (a 9 mm small, a rifle bigger), a shotgun's
         pellets share one blast that is big up close and falls off with
         range. Every round landed on one frame is summed and resolved once.
       · WHAT: head = the head snaps along the line; torso = he folds over it
         and reels 1-3 steps along the line (more for bigger rounds); leg =
         that knee gives and he drops onto it for about a second, then rises
         (a heavy round, or a leg shot at a run, takes him down); arm = it
         hangs dead and the other hand clamps it (an armed city man shot in
         the gun arm may drop the gun, through the same pickup a cuffed man's
         gun becomes).
       · STACKING: a second round adds to the reaction and the steps still
         to take, never restarts it weaker; about three torso rounds inside a
         second put him down (SHOT_KD).
       · MOMENTUM: a man shot at a run stumbles on along it.
       · Never a turn of the whole body: his group yaw is not touched here;
         the root only ever travels along the round (plus his run). The
         SHOULDERS do turn: a round's line across the trunk (the hit point
         off his centre, crossed with the push) twists the trunk over the
         hips the way it went, and the reaction lasts as long as the hit was
         big (a 9 mm a beat, a rifle round longer).
       · ON THE FLOOR or GOING DOWN already: never a new reaction and never a
         restarted fall; the part it hit moves (the limp springs of a body
         out cold, MP.limpKick; a conscious man turns off it, MP.groundHit).
       · YOU: the same reaction on your own rig (no steps: your feet are
         yours), and a leg hit heavy enough takes you to that knee for as
         long as the knee is down (physics.js holds the stick only while the
         rig's fall is on). systems/capture.js hurtPlayer calls this.
     ============================================================ */
  const SHOT_KD = 2.0;          // stacked load (torso rounds, caliber-weighted) that puts him down
  const SHOT_DECAY = 0.5;       // load bled per second
  const SHOT_LEG_DOWN = 1.45;   // one round this heavy through a leg drops him outright
  const shotQ = [];
  const _sa = new THREE.Vector3(), _sb = new THREE.Vector3(), _sc = new THREE.Vector3(), _sd = new THREE.Vector3(), _sP = new THREE.Vector3();
  const ZN = ["head", "torso", "armL", "armR", "legL", "legR"];
  function koMode() { const m = CBZ.game && CBZ.game.mode; return m === "city" || m === "escape"; }
  function shotRec(ch) {
    return ch._shotR || (ch._shotR = { a: null, B: null, queued: false, e: 0, dx: 0, dz: 0,
      head: 0, torso: 0, armL: 0, armR: 0, legL: 0, legR: 0, load: 0, loadT: 0, tq: 0 });
  }
  // which part of him the round found: nearest capsule surface on the live rig
  function shotZone(ch, P) {
    const Z = zonesOf(ch);
    const dH = Math.sqrt(P.distanceToSquared(Z.head.c)) - Z.head.r;
    const dT = Math.sqrt(Math.min(segDist2(P, Z.cA, Z.cB), segDist2(P, Z.dA, Z.dB))) - Z.chestR - 0.03;
    ch.parts.la.getWorldPosition(_sa); ch.parts.ra.getWorldPosition(_sb);
    const dAL = Math.sqrt(Math.min(segDist2(P, _sa, Z.fL), segDist2(P, Z.fL, Z.wL))) - Z.armR;
    const dAR = Math.sqrt(Math.min(segDist2(P, _sb, Z.fR), segDist2(P, Z.fR, Z.wR))) - Z.armR;
    const gy = ch.group.position.y;
    _sc.set(Z.lB.x, gy, Z.lB.z); _sd.set(Z.rB.x, gy, Z.rB.z);
    let dLL = Math.sqrt(Math.min(segDist2(P, Z.lA, Z.lB), segDist2(P, Z.lB, _sc))) - Z.legR;
    let dLR = Math.sqrt(Math.min(segDist2(P, Z.rA, Z.rB), segDist2(P, Z.rB, _sd))) - Z.legR;
    // below the hip joints nothing but a leg is there
    if (P.y < Math.min(Z.lA.y, Z.rA.y)) { if (dLL < dLR) return "legL"; return "legR"; }
    let z = "torso", d = dT;
    if (dH < d) { z = "head"; d = dH; }
    if (dAL < d) { z = "armL"; d = dAL; }
    if (dAR < d) { z = "armR"; d = dAR; }
    if (dLL < d) { z = "legL"; d = dLL; }
    if (dLR < d) { z = "legR"; d = dLR; }
    return z;
  }
  V.shotZone = function (t, P) { const B = bod(t), ch = B && B.ch; return ch && MPf() && P && P.x === P.x ? shotZone(ch, P.isVector3 ? P : _sP.set(P.x, P.y, P.z)) : null; };   // (some callers hand a plain {x, y, z})
  /* DID THE ROUND GO THROUGH HIM? One rule for every gun path, handed to the
     blood as opts.exit (an exit wound sprays out of the far side; a round that
     stays in bleeds from the entry alone). A full-bore round through a body
     exits from ~0.78 calibre up (gore.js's own through-rule: a service
     pistol and up go through a chest, a pocket SMG round stays in); through
     a skull from ~0.5, a limb from ~0.55; buckshot pellets stay in unless the
     muzzle was touching (under 2 m); a round already spent on cover (spent)
     and a less-lethal never exit. o = { cal, wkey, pellets, head, zone, dist,
     spent, nonlethal } */
  V.roundExits = function (o) {
    if (!o || o.nonlethal || o.spent) return false;
    const cal = o.cal > 0 ? o.cal : 1;
    const pellets = o.pellets > 1 || (o.wkey === "shotgun" && !(o.pellets === 1));
    if (pellets) return (o.dist != null ? o.dist : 6) < 2;
    const limb = o.zone === "armL" || o.zone === "armR" || o.zone === "legL" || o.zone === "legR";
    if (o.head || o.zone === "head") return cal >= 0.5;
    return cal >= (limb ? 0.55 : 0.78);
  };
  V.shot = function (t, o) {
    o = o || EMPTY;
    if (!t) return false;
    const B = bod(t), ch = B && B.ch, MP = MPf();
    if (!ch || !MP || !B.pos || B.dead() || !ch.parts || !ch.parts.la) return false;
    // a seated / lying / transitioning / carried / held body is somebody else's to move
    if (t._npcAttached || ch.sitting || ch.lying || t._propLie || (CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(t)) || (typeof V.held === "function" && V.held(t))) return false;
    if (B.isPlayer && CBZ.fps && CBZ.fps.active) return false;    // first person: the lens takes it (shake), not a pose
    // knocked flat by something that is not the rig's own fall: grapple's body
    if (!(ch.fall && ch.fall.on) && B.down()) return false;
    let dx = 0, dz = 0;
    if (o.dir) { dx = o.dir.x || 0; dz = o.dir.z || 0; }
    if (dx * dx + dz * dz < 1e-8 && o.fromX != null) { dx = B.pos.x - o.fromX; dz = B.pos.z - o.fromZ; }
    if (dx * dx + dz * dz < 1e-8) { const y = B.yaw(); dx = -Math.sin(y); dz = -Math.cos(y); }
    const l = Math.hypot(dx, dz); dx /= l; dz /= l;
    let e = (o.cal > 0 ? o.cal : 1) * (o.share > 0 ? o.share : 1) * (o.power != null ? o.power : 1);
    if (o.wkey === "shotgun") { const d = o.dist != null ? o.dist : 6; e *= d < 3 ? 1.4 : d > 16 ? 0.3 : 1.4 - (d - 3) * 0.085; }
    let zone = "torso";
    if (o.head) zone = "head";
    else if (o.point && o.point.x != null) {
      _sP.set(o.point.x, o.point.y, o.point.z);
      zone = shotZone(ch, _sP);
    }
    // the caller's blood reads this back (o is the caller's own record)
    if (o !== EMPTY && typeof o === "object") o.exit = V.roundExits({ cal: o.cal, wkey: o.wkey, pellets: o.share > 0 && o.share < 1 ? 2 : 1, head: o.head, zone, dist: o.dist, spent: o.spent });
    const R = shotRec(ch);
    if (zone !== "head") noteHole(ch, zone, o.point);
    R.e += e; R.dx += dx * e; R.dz += dz * e; R[zone] += e;
    // the twist it puts in the trunk: (r x F).y in his frame, r = the hit
    // point off his centre line, F = the round's push
    if (o.point && o.point.x != null && zone !== "legL" && zone !== "legR") {
      const yaw = B.yaw(), c = Math.cos(yaw), sn = Math.sin(yaw);
      const rx = (o.point.x - B.pos.x) * c - (o.point.z - B.pos.z) * sn;
      const rz = (o.point.x - B.pos.x) * sn + (o.point.z - B.pos.z) * c;
      const fx = dx * c - dz * sn, fz = dx * sn + dz * c;
      R.tq += (rz * fx - rx * fz) * e;
    }
    if (!R.queued) { R.queued = true; R.a = t; R.B = B; shotQ.push(R); }
    return true;
  };
  /* WHERE IT WENT IN, in the frame of the part it is in (rig units): his hands go there
     (entities/meleeposes.js ch.hole). Nobody knows the point: somewhere on the front of him. */
  const _nh = new THREE.Vector3();
  function noteHole(ch, zone, P) {
    const H = ch.hole || (ch.hole = { arm: 0, leg: 0, low: false, x: 0, y: 0, z: 0, nx: 0, n: 0 }), D = MPf().dims(ch);
    H.n++; H.low = H.neck = false; H.x = 0;
    H.arm = zone === "armL" ? 1 : zone === "armR" ? -1 : 0;
    H.leg = zone === "legL" ? 1 : zone === "legR" ? -1 : 0;
    const part = H.arm ? (H.arm > 0 ? ch.parts.la : ch.parts.ra) : H.leg ? (H.leg > 0 ? ch.parts.rl : ch.parts.ll) : ch.body, known = !!P && P.x === P.x && P.x != null, lim = (v, a, b) => v < a ? a : v > b ? b : v;
    if (known) { part.updateWorldMatrix(true, false); part.worldToLocal(_nh.set(P.x, P.y, P.z)); }
    if (H.arm) {
      const lo = part.userData && part.userData.low;
      H.low = known && !!lo && _nh.y < -D.l1;
      if (H.low) { lo.updateWorldMatrix(true, false); lo.worldToLocal(_nh.set(P.x, P.y, P.z)); H.y = lim(_nh.y, D.fy * 0.8, -0.05); }
      else H.y = known ? lim(_nh.y, -D.l1 * 0.85, -0.12) : -D.l1 * 0.6;
    } else if (H.leg) {
      H.low = known && _nh.y < -D.g1 * 1.05;
      H.y = known ? lim(_nh.y, -D.g1 * 0.72, -D.g1 * 0.34) : -D.g1 * 0.55;
    } else {
      H.x = known ? lim(_nh.x, -D.torsoW * 0.46, D.torsoW * 0.46) : (H.n * 7 % 5 - 2) * 0.05;
      H.neck = zone === "neck" || (known && _nh.y > D.shY + 0.01);
      H.y = known ? lim(_nh.y, D.hipY + 0.04, D.shY - 0.06) : D.hipY + 0.20 + (H.n * 3 % 4) * 0.12;
      // (how far out his front is there, in whatever he has on, and which way it faces)
      const f = CBZ.charArmTo && CBZ.charArmTo.bodyFront, z = f ? f(ch, H.x, H.y) : null, l = f ? f(ch, H.x - 0.07, H.y) : null, r = f ? f(ch, H.x + 0.07, H.y) : null;
      H.z = z != null ? z : D.torsoD * 0.5;
      H.nx = H.neck ? (known ? lim(_nh.x / 0.07, -1, 1) : 0) : l != null && r != null ? lim((l - r) / 0.14, -1.2, 1.2) : 0;
    }
  }
  V.noteHole = function (t, zone, P) { const B = bod(t); if (B && B.ch && MPf()) noteHole(B.ch, zone, P); };
  // he holds it (s), and for that long his feet are not sure of the floor (dx dz: the way it drove him)
  function holdsIt(t, B, ch, z, secs, w, dx, dz) {
    ch.clutchZ = z; ch.clutchT = Math.max(ch.clutchT || 0, secs); ch.clutchW = w;
    if (B.isPlayer) return;
    for (let i = 0; i < sways.length; i++) if (sways[i].a === t) { sways[i].on = Math.max(sways[i].on, secs); sways[i].dx = dx; sways[i].dz = dz; return; }
    if (sways.length < 24) sways.push({ a: t, B, ch, on: secs, next: 0.75 + 0.4 * swayRand(ch), n: 0, dx, dz });
  }
  function lxOf(B, dx, dz) { const y = B.yaw(); return dx * Math.cos(y) - dz * Math.sin(y); }
  const sways = [];
  function swayRand(ch) { const x = Math.sin((ch.phase || 0) * 12.9898 + (ch.hole ? ch.hole.n : 0) * 4.1 + clock * 7.7) * 43758.5453; return x - Math.floor(x); }
  function stepSways(dt) {
    for (let i = sways.length - 1; i >= 0; i--) {
      const w = sways[i], ch = w.ch;
      w.on -= dt; w.next -= dt;
      if (w.on <= 0 || gone(ch) || w.B.dead() || w.B.down()) { sways.splice(i, 1); continue; }
      if (w.next > 0 || onKnee(ch)) continue;
      const r = swayRand(ch), q = swayRand(w), G = ch._gv;
      w.next = 0.55 + 0.75 * r; w.n++;
      if ((ch.footStep && ch.footStep.on) || ch.punchT > 0 || ch.kickT > 0 || (ch._abSpd || 0) > 0.3 || (G && Math.hypot(G.vx || 0, G.vz || 0) > 0.4) || (V.holdOf && V.holdOf(w.a)) || strikeOf(w.a)) continue;
      // on the way it drove him, and now and then one forward to catch it
      const a = Math.atan2(w.dx, w.dz) + (q - 0.5) * 0.5, l = q > 0.78 ? -0.08 : 0.10 + 0.14 * r;
      stepAlong(w.a, w.B, ch, Math.sin(a) * Math.sign(l), Math.cos(a) * Math.sign(l), Math.abs(l), 0.30);
    }
  }
  // the reaction on the rig: a bigger hit takes it over, a smaller one feeds
  // it, the same kind again holds it at its peak and grows it
  function shotReact(ch, B, kind, px, pz, amt, dur, side, tw) {
    let hr = ch.hitReact;
    if (!hr) hr = ch.hitReact = { on: false, kind: "snap", t: 0, dur: 0.5, lx: 0, lz: -1, side: "L", amt: 1, blow: "straight" };
    const yaw = B.yaw(), c = Math.cos(yaw), s = Math.sin(yaw);
    const lx = px * c - pz * s, lz = px * s + pz * c;
    const left = hr.on ? (hr.amt || 1) * Math.max(0, 1 - hr.t / Math.max(0.05, hr.dur)) : 0;
    if (hr.on && hr.kind === kind) {
      hr.amt = Math.min(1.6, Math.max(hr.amt || 0, amt) + amt * 0.35);
      hr.t = Math.min(hr.t, 0.06); hr.dur = Math.max(hr.dur, dur);
      hr.lx = (hr.lx + lx) * 0.5; hr.lz = (hr.lz + lz) * 0.5;
      if (side) hr.side = side;
    } else if (!hr.on || amt >= left) {
      hr.on = true; hr.kind = kind; hr.t = 0; hr.amt = amt; hr.dur = dur; hr.lx = lx; hr.lz = lz;
      hr.blow = "straight"; if (side) hr.side = side;
    } else {
      hr.amt = Math.min(1.6, hr.amt + amt * 0.3);
      hr.t = Math.min(hr.t, 0.06);
    }
    hr.shot = true;
    hr.tw = Math.max(-0.45, Math.min(0.45, tw || 0));
  }
  function resolveShot(R, MP) {
    const t = R.a, B = R.B, ch = B && B.ch;
    const E = R.e;
    let dx = R.dx, dz = R.dz;
    let zone = "torso", ze = -1;
    for (let i = 0; i < ZN.length; i++) if (R[ZN[i]] > ze) { ze = R[ZN[i]]; zone = ZN[i]; }
    const body = R.torso + R.legL + R.legR + 0.5 * (R.armL + R.armR);
    const tq = R.tq;
    R.queued = false; R.a = null; R.B = null; R.e = 0; R.dx = 0; R.dz = 0; R.tq = 0;
    for (let i = 0; i < ZN.length; i++) R[ZN[i]] = 0;
    if (!ch || !(E > 0) || B.dead()) return;
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    R.load = Math.max(0, R.load - (clock - R.loadT) * SHOT_DECAY) + body;
    R.loadT = clock;
    if (ch._carry && CBZ.carry) CBZ.carry.spill(ch, { x: dx * Math.min(2, E), z: dz * Math.min(2, E) });
    const noKo = !koMode();
    const f = ch.fall;
    const kk = E > 1.6 ? 1.6 : E;
    if (f && f.on) {
      // already on the knee: enough more and he goes all the way down
      if (f.variant === "kneel" && R.load >= SHOT_KD && !B.isPlayer) {
        R.load = 0;
        V.knockdown(t, { dir: { x: dx, z: dz }, power: Math.min(1, 0.45 + 0.3 * E), ko: false, dur: 1.2, noKo });
        return;
      }
      // going down or down: the part it hit moves, nothing restarts
      const yaw = B.yaw(), lx = dx * Math.cos(yaw) - dz * Math.sin(yaw), fz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      if (f.ko && MP.limpKick) {
        const part = zone === "armL" ? "la" : zone === "armR" ? "ra" : zone === "legL" ? "rl" : zone === "legR" ? "ll" : zone === "head" ? "head" : "core";
        MP.limpKick(ch, part, lx >= 0 ? 1 : -1, 0.3 + 0.4 * kk, fz, tq * 8);
      } else if (MP.groundHit && f.phase === "down") MP.groundHit(ch, lx, 0.4 + 0.4 * kk);
      return;
    }
    // whatever he was throwing is gone
    const his = strikeOf(t);
    if (his) finish(his, true);
    ch.punchT = 0; ch.kickT = 0;
    // MOMENTUM: a man shot at a run carries on along it
    // The fighting-stance clock sleeps during ordinary walking. Use the
    // stride that actually led into the hit, including lateral movement.
    const gait = ch._gv;
    const speed = Math.hypot(gait?.vx || 0, gait?.vz || 0);
    const mv = Math.min(1, Math.max(speed, ch._abSpd || 0) / 5);
    let px = dx, pz = dz;
    if (mv > 0.5) {
      const yaw = B.yaw();
      const ux = speed > 0.75 ? gait.vx / speed : Math.sin(yaw);
      const uz = speed > 0.75 ? gait.vz / speed : Math.cos(yaw);
      px = dx * E + ux * 1.2 * mv; pz = dz * E + uz * 1.2 * mv;
      const pl = Math.hypot(px, pz) || 1; px /= pl; pz /= pl;
    }
    const legHit = zone === "legL" || zone === "legR";
    const k = kk;
    // the trunk's turn off the round's line (rad), bigger for a bigger round
    const tw = Math.max(-0.45, Math.min(0.45, tq * 1.6));
    if (B.isPlayer) {
      // YOU: the reaction on your rig, no steps (your feet are yours); only a
      // truly massive leg round drops you to a knee, and never during get-up grace.
      if (legHit && E >= 1.85 && !(CBZ.player && (CBZ.player._kdGrace || 0) > 0)) { V.knockdown(t, { variant: "kneel", side: zone === "legR" ? 1 : -1, dir: { x: dx, z: dz }, ko: false, dur: 0.35 + 0.2 * Math.min(1, E - 1.5) }); return; }
      if (zone === "head") shotReact(ch, B, "snap", dx, dz, 0.6 + 0.5 * k, 0.5 + 0.2 * Math.min(1, k), null, 0);
      else if (zone === "armL" || zone === "armR") shotReact(ch, B, "arm", dx, dz, 0.6 + 0.4 * k, 0.9 + 0.3 * k, zone === "armL" ? "L" : "R", tw);
      else if (legHit) shotReact(ch, B, "buckle", dx, dz, 0.6 + 0.4 * k, 0.5 + 0.25 * k, zone === "legL" ? "L" : "R", 0);
      else shotReact(ch, B, "shot", dx, dz, 0.35 + 0.4 * k, 0.5 + 0.3 * k, null, tw);
      if (!legHit && zone !== "head") holdsIt(t, B, ch, "hole", 0.7 + 0.5 * k, 0.6, dx, dz);
      return;
    }
    if (R.load >= SHOT_KD || (legHit && (E >= SHOT_LEG_DOWN || mv > 0.5)) || (E >= 1.1 && ch._sKn > 0.3)) {
      R.load = 0;
      V.knockdown(t, { dir: { x: px, z: pz }, power: Math.min(1, 0.45 + 0.3 * E), ko: false, dur: 1.2, noKo });
      return;
    }
    if (legHit) {
      // that knee gives: down onto it, held about a second, then up
      V.knockdown(t, { variant: "kneel", side: zone === "legR" ? 1 : -1, dir: { x: dx, z: dz }, ko: false, dur: 0.8 + 0.3 * Math.min(1, E), noKo });
      return;
    }
    if (zone === "head") {
      shotReact(ch, B, "snap", dx, dz, 0.6 + 0.5 * k, 0.55 + 0.2 * Math.min(1, k), null, 0);
      if (E > 1) reel(t, B, ch, px, pz, 1, 0.12 + 0.08 * k, 0.28);
      ch.clutchS = lxOf(B, dx, dz) > 0 ? -1 : 1; holdsIt(t, B, ch, "face", 1.2 + k, 0.8, dx, dz);
    } else if (zone === "armL" || zone === "armR") {
      shotReact(ch, B, "arm", dx, dz, 0.6 + 0.4 * k, 0.9 + 0.35 * k, zone === "armL" ? "L" : "R", tw);
      reel(t, B, ch, px, pz, 1, 0.08 + 0.08 * k, 0.26);
      holdsIt(t, B, ch, "hole", 3 + 2.5 * k, 0.9, dx, dz);
      // the gun hand: the city's own drop (the pickup a cuffed man's gun becomes)
      if (zone === "armR" && t.armed && t.weapon && t.kind !== "cop" && CBZ.cityDropWeapon &&
          CBZ.game && CBZ.game.mode === "city" && Math.random() < Math.min(0.85, 0.3 + 0.35 * E)) {
        const hp = ch.sockets && ch.sockets.rightHand ? ch.sockets.rightHand.getWorldPosition(_sa) : B.pos;
        try {
          CBZ.cityDropWeapon(hp.x, hp.z, t.weapon, t.ammo ?? 12, { y: B.pos.y || 0 });
          t.armed = false; t.weapon = null; t.ammo = 0;
          if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(t);
        } catch (e) { /* city drops not built */ }
      }
    } else if (mv > 0.5) {
      // hit at a run: he pitches forward along it and stumbles on
      shotReact(ch, B, "stagger", px, pz, 0.6 + 0.4 * k, 0.45 + 0.2 * k, null, tw);
      reel(t, B, ch, px, pz, 1, 0.22 + 0.12 * k, 0.26);
      holdsIt(t, B, ch, "hole", 2 + 2 * k, 0.9, dx, dz);
    } else {
      // the torso: jerks, curls over it and reels back along the line, 1-3 steps;
      // it lasts as long as the round was big, and then he is holding it
      shotReact(ch, B, "shot", dx, dz, 0.45 + 0.45 * k, 0.75 + 0.45 * Math.min(1.2, k), null, tw);
      const n = E < 0.9 ? 1 : E < 1.45 ? 2 : 3;
      reel(t, B, ch, dx, dz, n, Math.min(0.38, 0.14 + 0.12 * E), 0.28);
      holdsIt(t, B, ch, "hole", 2.4 + 2.6 * k, 0.9, dx, dz);
    }
  }

  /* HITSTOP: both bodies freeze together on contact (ch.freezeT, wall time);
     the whole world only stops when the player is one of them. */
  V.hitstop = function (att, tgt, secs, playerInvolved) {
    const s = secs == null ? 0.06 : secs;
    const A = bod(att), T = tgt ? bod(tgt) : null;
    if (A && A.ch) A.ch.freezeT = Math.max(A.ch.freezeT || 0, s);
    if (T && T.ch) T.ch.freezeT = Math.max(T.ch.freezeT || 0, s);
    const pl = playerInvolved != null ? playerInvolved : !!((A && A.isPlayer) || (T && T.isPlayer));
    if (pl && CBZ.doHitstop) CBZ.doHitstop(s);
  };

  /* ============================================================
     GROUND AND POUND — the one hit button on a man who is down.
     (OWNER: "add headbutting and ground and pound, legit UFC level".)
     V.groundStrike(att, tgt, opts) gets you ON him the first time (a quick
     slide to kneel astride his belly, facing his head: THE MOUNT, posed by
     entities/meleeposes.js off ch.mount) and throws the next blow of the
     sequence a cage fighter actually throws from there: punches in twos,
     left-right, then the elbow dropped with the whole torso on its point,
     two more, then the hammerfist. Every blow resolves on its beat (there is
     no contact test against a man lying under you: the fist is going into
     the floor through his face) and his head turns off it, hits the floor
     and comes back; a conscious man covers up. You stay on him while you
     keep hitting; stop for a moment, walk off him, or let him get up and
     the mount is over. opts: onLand(res) as V.strike (res.zone "head"),
     kind (force a blow), heavy, power, weapon (a blade stabs from the
     mount), rng, reach (how far away you may start, default 2.2 m).
     ============================================================ */
  const mounts = [];
  const GNP_SEQ = ["gnp", "gnp", "gnpElbow", "gnp", "gnp", "hammer"];
  function ridden(a) {
    for (let i = 0; i < mounts.length; i++) { const M = mounts[i]; if (M.t === a && (M.slide >= 1 || M.stage === 2 || M.leaving)) return true; }
    return false;
  }
  function mountOf(a) { for (let i = 0; i < mounts.length; i++) if (mounts[i].a === a) return mounts[i]; return null; }
  V.mountOf = mountOf;
  V.mounts = mounts;
  V.moveBody = moveBy;                 // (systems/wrestle.js moves its pairs by the same swept step)
  /* THE ONE WHO TOOK HIM DOWN IS ALREADY ON HIM. After a trip or a tackle
     (systems/wrestle.js) there is no walk round him and no step over: the two
     of them go over together, and the man on top comes down astride. His root
     rides from where he let go to the seat while the other falls under him. */
  // any step he was still taking (a lunge, a stagger) is over: his root is somebody else's now
  V.settle = function (a) {
    dropReel(a);
    for (let i = moves.length - 1; i >= 0; i--) if (moves[i].a === a) moves.splice(i, 1);
    const B = bod(a), fs = B && B.ch && B.ch.footStep;
    if (fs) fs.on = false;
  };
  V.mountFall = function (att, tgt) {
    const Ba = bod(att), Bt = bod(tgt);
    if (!Ba || !Bt || !Ba.ch || !Bt.ch || Ba.dead() || mountOf(att)) return null;
    for (let i = 0; i < mounts.length; i++) if (mounts[i].t === tgt) return null;
    V.settle(att);
    const M = { a: att, Ba, t: tgt, Bt, n: 0, idle: 0, slide: 0, drift: 0, lastX: Ba.pos.x, lastZ: Ba.pos.z, side: "r", crouchSet: false, fall: 0, rngW: Math.random };
    M.rx0 = Ba.pos.x; M.rz0 = Ba.pos.z; M.yaw0 = Ba.yaw(); M.flank = 1;
    mounts.push(M); att._gnpOn = tgt;
    Ba.ch.mount = false; Ba.ch._mountGo = true;
    return M;
  };
  function dismount(M) {
    const i = mounts.indexOf(M);
    if (i >= 0) mounts.splice(i, 1);
    if (M.a) M.a._gnpOn = null;
    const ch = M.Ba && M.Ba.ch;
    if (ch && ch._mStep) ch._mStep.on = false;
    if (ch) { ch.mount = false; ch._mountGo = false; ch._mountTop = null; ch._mountHalfW = 0; ch._mountR = 0; ch._mountOn = null; }
    if (M.Ba && M.Ba.isPlayer && CBZ.player) {
      CBZ.player._gnpOn = null;
      if (M.crouchSet) CBZ.player.crouch = false;
    }
  }
  V.dismount = function (a) { const M = mountOf(a); if (M) dismount(M); };
  V.groundStrike = function (att, tgt, opts) {
    opts = opts || EMPTY;
    const Ba = bod(att), Bt = bod(tgt);
    if (!Ba || !Bt || !Bt.ch || !Bt.pos || !Ba.pos || Ba.dead() || Ba.down() || !Bt.down()) return null;
    const tch = Bt.ch;
    if (!tch.head || !tch.body) return null;
    let M = mountOf(att);
    if (M && M.t !== tgt) { dismount(M); M = null; }
    // (he was getting off: still on his knees or just up, he goes back down; already stepping off, the blow has to wait)
    if (M && M.leaving) { if (M.leaving === 1) M.leaving = 0; else return null; }
    if (!M) {
      const d = Math.hypot(Bt.pos.x - Ba.pos.x, Bt.pos.z - Ba.pos.z);
      if (d > (opts.reach || 2.2)) return null;
      for (let i = 0; i < mounts.length; i++) if (mounts[i].t === tgt) return null;   // somebody is already on him
      M = { a: att, Ba, t: tgt, Bt, n: 0, idle: 0, slide: 0, drift: 0, lastX: Ba.pos.x, lastZ: Ba.pos.z, side: "r", crouchSet: false, rngW: opts.rng || Math.random };
      mounts.push(M);
      att._gnpOn = tgt;
      if (Ba.isPlayer && CBZ.player) {
        CBZ.player._gnpOn = tgt;
        if (!CBZ.player.crouch) { CBZ.player.crouch = true; M.crouchSet = true; }   // the eye comes down with you
      }
      /* HE GETS ON HIM, HE IS NOT SLID THROUGH HIM. The kneel used to begin
         the frame the button went down, while the root was still sliding
         across the floor to the seat. He walks to the seat, kneels when
         he is over it, and the first blow waits for that (stepMounts). */
      if (Ba.ch) { Ba.ch.mount = false; Ba.ch._mountGo = true; }
    }
    M.idle = 0;
    const blade = !!(opts.weapon && opts.weapon.blade);
    const kind = blade ? "stab" : (opts.kind || GNP_SEQ[M.n % GNP_SEQ.length]);
    let arm = opts.arm;
    if (!arm) {
      if (kind === "gnp") { M.side = M.side === "l" ? "r" : "l"; arm = M.side; }
      else arm = M.side === "l" ? "r" : "l";                  // the power shots come off the other hand
    }
    const S = V.strike(att, tgt, { kind, arm, heavy: !!opts.heavy, power: opts.power, lunge: false, snap: 0,
      weapon: opts.weapon || null, rng: opts.rng,
      onBeat: function (St) { groundLand(St, M, opts); } });
    if (!S) return null;
    M.n++;
    return S;
  };
  /* ============================================================
     THE BOOT — a standing man's kicks at a man on the floor.
     There was no kick for him: a standing kick's contact test skips a
     downed body, so the only thing a man on his feet could do to one on
     the floor was get down on him. V.groundKick(att, tgt, opts) throws
       "stomp"   the knee comes up over him and the heel is driven down
                 onto his trunk with the weight behind it
       "soccer"  the leg swings back and through, low, into his side
     from where the kicker stands (he steps in or back to the range the
     leg needs, the same step a standing kick takes, measured to the SPOT
     on the body, not to its root). It resolves on its beat like the
     mounted blows, but only if the foot is actually at the spot then:
     kicked from too far, or at a man who has been dragged off, it is a
     miss. Not from the mount (you are kneeling on him). opts: kind,
     heavy, power, onLand(res), onWhiff(res), maxLunge, rng.
     ============================================================ */
  const _gk = new THREE.Vector3(), _gkp = new THREE.Vector3();
  V.groundKick = function (att, tgt, opts) {
    opts = opts || EMPTY;
    const MP = MPf(), Ba = bod(att), Bt = bod(tgt);
    if (!MP || !Ba || !Bt || !Bt.ch || !Ba.ch || !Bt.pos || !Ba.pos || Ba.dead() || Ba.down() || !Bt.down()) return null;
    if (!Bt.ch.body || !MP.KICKS || !MP.KICKS.stomp) return null;
    if (mountOf(att)) return null;
    const kind = opts.kind === "stomp" ? "stomp" : "soccer";
    aimPoint(zonesOf(Bt.ch), "floor", kind, null, Ba.pos, _gk);
    const d = Math.hypot(_gk.x - Ba.pos.x, _gk.z - Ba.pos.z);
    const maxL = opts.maxLunge != null ? opts.maxLunge : (Ba.isPlayer ? 0.75 : 0.45);
    if (d - V.reachOf(kind, att) * 0.92 > maxL + 0.12) return null;          // too far to step to: walk up first
    /* WHERE HE STANDS TO DO IT, chosen before the kick. He used to step
       straight toward the spot on the man to the kick's range and plant
       there, whatever of the man lay under him: the standing shin in an
       outflung forearm, and the part pass moving that foot about during
       the kick. The place is on the circle of the kick's range round the
       spot: where he already is on it if both feet are on clear floor
       there (each foot probed heel, middle and toe against the man's
       parts, with a shin's clearance), else the nearest bearing to either
       side that is, out to a quarter turn. He steps to it, then kicks. */
    let standAt = null;
    const BP = CBZ.bodyParts, kch = Ba.ch;
    if (BP && BP.topAt && BP.near && BP.near(kch)) {
      const R = V.reachOf(kind, att) * 0.92, fy = (Ba.pos.y || 0) + 0.05, sc = scaleOf(kch) / 0.7;
      const b0 = Math.atan2(Ba.pos.x - _gk.x, Ba.pos.z - _gk.z);
      for (let q = 0; q < 7 && !standAt; q++) {
        const a = b0 + (q === 0 ? 0 : (q & 1 ? 1 : -1) * 0.5 * ((q + 1) >> 1));
        const qx = _gk.x + Math.sin(a) * R, qz = _gk.z + Math.cos(a) * R;
        if (Math.hypot(qx - Ba.pos.x, qz - Ba.pos.z) > maxL + 0.3) continue;
        const fx = -Math.sin(a), fz = -Math.cos(a), rx = fz, rz = -fx;   // facing the spot from there; his own left
        let clear = true;
        for (let k = 0; k < 4 && clear; k++) {
          // the two feet of a stance (lead forward and in, rear back and out) and of a square stand
          const lat = (k === 0 ? 0.115 : k === 1 ? -0.164 : k === 2 ? 0.09 : -0.09) * sc, fore = (k === 0 ? 0.21 : k === 1 ? -0.21 : 0) * sc;
          for (let e = -1; e <= 1 && clear; e++) {
            const o = fore + (e < 0 ? -0.07 : e > 0 ? 0.13 : 0.03) * sc;
            // (a SHIN's clearance, 11 cm, not a sole's 7: the shin above the foot is thicker than the foot)
            if (BP.topAt(kch, qx + rx * lat + fx * o, qz + rz * lat + fz * o, 0.11 * sc) > fy) clear = false;
          }
          /* ...AND WHERE THE SHIN LEANS TO. In the kick the hips go across over
             the standing foot and forward: the knee of that leg ends a hand's
             width in toward the middle and ahead of its ankle, and the shin
             between them was in a thigh the foot itself had cleared. */
          if (clear && BP.topAt(kch, qx + rx * lat * 0.35 + fx * (fore + 0.10 * sc), qz + rz * lat * 0.35 + fz * (fore + 0.10 * sc), 0.11 * sc) > fy) clear = false;
        }
        if (clear) standAt = { x: qx, z: qz };
      }
    }
    return V.strike(att, tgt, { kind, heavy: !!opts.heavy, power: opts.power, rng: opts.rng, maxLunge: maxL, standAt: standAt,
      aimAt: { x: _gk.x, y: _gk.y, z: _gk.z }, onWhiff: opts.onWhiff || null,
      onBeat: function (St) { floorKickLand(St, tgt, opts); } });
  };
  const _fkM = { t: null };
  const _mfs = { x: 0, z: 0 };
  function floorKickLand(S, tgt, opts) {
    const MP = MPf(), Ba = S.Ba, ch = Ba && Ba.ch, Bt = bod(tgt);
    if (!MP || !ch || !Bt || !Bt.pos) return;
    // is the foot there? (the leg is at full reach on this beat)
    MP.strikePoint(ch, S.kind, S.arm, _gkp);
    const tol = 0.26 * (scaleOf(ch) / 0.7);
    if (!S.hasAim || !Bt.down() || _gkp.distanceToSquared(S.aim) > tol * tol) { S.landed = false; whiff(S); return; }
    // it stops on him
    ch.kickLandP = S.p; ch._mKLandE = MP.kickDrive ? MP.kickDrive(S.p) : 1;
    if (CBZ.bodyParts) CBZ.bodyParts.count("strike");
    _fkM.t = tgt;
    groundLand(S, _fkM, opts);
    _fkM.t = null;
    // a body with nothing holding it up is moved by it
    const tch = Bt.ch, f = tch && tch.fall;
    if (f && f.on && !f.ko && !Bt.dead() && S.res) {
      if (f.variant === "kneel" || f.variant === "liver" || f.phase === "getup") V.knockdown(tgt, { variant: "back", dir: S.res.dir, ko: false, power: 0.6, travel: 0.35, dur: 1.2 });      // off his knee, or half way up, and over
      else {
        const yaw = Bt.yaw(), lx = S.res.dir.x * Math.cos(yaw) - S.res.dir.z * Math.sin(yaw);
        if (MP.curl) MP.curl(tch, 1.5, lx >= 0 ? -1 : 1);                                        // (he turns his front from the boot and draws his knees up)
        if (!Bt.isPlayer && tgt.ko > 0 && CBZ.melee && CBZ.melee.attackersOn(tgt) > 2) tgt.ko = Math.max(tgt.ko, MP.fallTimes(f.variant).getup + 0.8);
      }
    }
    if (f && f.on && f.ko && MP.limpKick && S.res) {
      const yaw = Bt.yaw(), lx = S.res.dir.x * Math.cos(yaw) - S.res.dir.z * Math.sin(yaw);
      MP.limpKick(tch, "core", lx >= 0 ? 1 : -1, 0.5 + 0.6 * S.res.power, S.kind === "stomp" ? 0 : 0.6, 0);
    }
  }
  function groundLand(S, M, opts) {
    const Ba = S.Ba, Bt = bod(M.t);
    if (!Ba || !Bt || !Bt.pos) return;
    const res = S.res, tch = Bt.ch;
    if (S.hasAim) res.point.copy(S.aim);
    else res.point.set(Bt.pos.x, (Bt.pos.y || 0) + 0.2, Bt.pos.z);
    let dx = res.point.x - Ba.pos.x, dz = res.point.z - Ba.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    res.dir.x = dx / d; res.dir.z = dz / d;
    res.landed = true; res.blocked = false; res.target = M.t;
    res.zone = S.level === "ground" ? "head" : "body";
    // a man covering up under you takes some of it on his forearms
    const covering = tch && tch.gHit && tch.gHit.on && tch.fall && !tch.fall.ko && tch.gHit.t < 1.2;
    res.dmgMul = (res.zone === "head" ? 1 : 0.8) * (covering ? 0.7 : 1);
    res.reaction = "none"; res.stagger = false;
    if (opts.onLand) opts.onLand(res);
    if (!S.Ba) return;
    const bothP = Ba.isPlayer || Bt.isPlayer;
    V.hitstop(S.att, M.t, 0.035 + 0.05 * res.power, bothP);
    if (bothP && CBZ.shake) CBZ.shake(0.12 + 0.32 * res.power);
    if (Ba.isPlayer && CBZ.fpsPunchLanded) CBZ.fpsPunchLanded(S.kind, S.heavy || res.power > 0.8);
    const MP = MPf();
    if (tch && MP && MP.groundHit && !Bt.dead()) MP.groundHit(tch, S.arm === "l" ? 1 : -1, 0.55 + 0.6 * res.power, S.level === "floor");
    if (CBZ.trauma && CBZ.trauma.strike) {
      try {
        CBZ.trauma.strike(M.t, 3 + 7 * res.power, { dir: { x: res.dir.x, y: -0.6, z: res.dir.z }, fromX: Ba.pos.x, fromZ: Ba.pos.z,
          y: res.point.y - ((Bt.pos && Bt.pos.y) || 0), zone: res.zone, flesh: 1 });
      } catch (e) { /* trauma off in this mode */ }
    }
    if (CBZ.goreBlow) CBZ.goreBlow(M.t, S.att, res.point, { dir: res.dir, dy: -0.5, force: res.power, zone: res.zone, blade: !!(S.weapon && S.weapon.blade) });
  }
  const _mh = new THREE.Vector3(), _mh2 = new THREE.Vector3(), _mb = new THREE.Vector3();
  function stepMounts(dt) {
    for (let i = mounts.length - 1; i >= 0; i--) {
      const M = mounts[i], Ba = M.Ba, Bt = M.Bt, tch = Bt && Bt.ch, p = Ba && Ba.pos;
      M.idle += dt;
      const busy = !!strikeOf(M.a);
      // walking off him: your own feet moved you since the mount placed you
      if (p) { const mv = Math.hypot(p.x - M.lastX, p.z - M.lastZ); if (M.slide >= 1 && !M.leaving && mv > 0.012) M.drift += mv; }
      if (!p || Ba.dead() || Ba.down() || !Bt.pos || !tch || !tch.head || !Bt.down() || M.drift > 0.22) { dismount(M); continue; }
      /* HE GETS OFF THE WAY HE GOT ON. When the mount is over (no blow for a
         while; the man under him is coming round) he used to be let go
         where he knelt: he stood up in place on top of the man, a leg
         either side or through him, and the contact rules shoved him off.
         From the seat he rises, the leg that crossed is stepped back over
         to the side he came from, his root goes back to the stand point
         with it, and only then is he free. */
      const fl = tch.fall;
      if (!M.leaving && ((!busy && M.idle > (Ba.isPlayer ? 1.7 : 1.2)) || (fl && fl.on && fl.phase === "getup"))) {
        if (M.slide >= 1 && Ba.ch && M.flank != null) { M.leaving = 1; M.leaveT = 0; }
        else { if (busy) V.cancelStrike(M.a); dismount(M); continue; }
      }
      // astride his belly, facing his head
      tch.head.getWorldPosition(_mh); tch.body.getWorldPosition(_mb);
      // (from the hip joints themselves: the trunk's own origin sits below them on some rigs, and the rider
      // knelt over the man's thighs, throwing punches that stopped a forearm short of his face)
      if (tch.parts && tch.parts.ll && tch.parts.rl) { tch.parts.ll.getWorldPosition(_mb); tch.parts.rl.getWorldPosition(_mh2); _mb.lerp(_mh2, 0.5); }
      let ux = _mh.x - _mb.x, uz = _mh.z - _mb.z;
      const L = Math.hypot(ux, uz);
      if (L < 0.2) { ux = Bt.pos.x - p.x; uz = Bt.pos.z - p.z; }
      const l2 = Math.hypot(ux, uz) || 1; ux /= l2; uz /= l2;
      const s = scaleOf(tch) / 0.7;
      /* ON HIS TRUNK AS IT LIES. The seat was measured 0.38 m from the
         origin of his body group toward his head, and that origin is at
         his hip joints: the rider knelt across his pelvis with his knees
         in the man's thighs. It is taken off his drawn trunk instead
         (CBZ.bodyParts: pelvis end to shoulder end): the rider's hips are
         45% of the way up it, over the low ribs, his knees on the floor
         outside the trunk above the hips and below the arms' roots. */
      let bx0 = _mb.x, bz0 = _mb.z, along = 0.17 * s, seatW = 0, bodyOK = false, aMin = 0, aMax = 0;
      const BPm = CBZ.bodyParts, PT = BPm && BPm.partsOf ? BPm.partsOf(tch, 0) : null;
      if (PT && PT.ok) {
        const f = PT.f, px = (f[0] + f[7]) * 0.5, pz = (f[2] + f[9]) * 0.5;
        const dx = (f[3] + f[10]) * 0.5 - px, dz = (f[5] + f[12]) * 0.5 - pz, l = Math.hypot(dx, dz);
        if (l > 0.2) {
          ux = dx / l; uz = dz / l; bx0 = px; bz0 = pz;
          const rs = Ba.ch ? scaleOf(Ba.ch) : 0.7;
          // his trunk across the floor, and where the rider's knees come down beside it
          const halfW = Math.hypot(f[0] - f[7], f[2] - f[9]) * 0.5 + f[6];
          const kneeX = Math.max(0.39 * rs, halfW + 0.094 * rs / 0.7 + 0.015), kneeZ = 0.085 * rs / 0.7;
          /* ...CLEAR OF HIS ARMS. The seat starts 45% of the way up his
             trunk and comes down toward his hips until neither knee is on
             one of his arms as they lie (chosen while getting on, then
             kept: a seat that followed his arms would crawl). If no seat
             is clear the knee comes down on the arm: a limp one is moved
             aside and stays there (humancontact limpYield). */
          if (M.frac == null || M.slide < 1) {
            const fy = (Bt.pos.y || 0) + 0.09 * rs / 0.7;
            // (no lower than 0.38: sat nearer his hips, as it was allowed to be
            // when his arms lay along his ribs, the rider's shins lay across his thighs)
            let pick = 0.45;
            for (let q = 0; q < 2; q++) {
              const fr = 0.45 - 0.07 * q, cx = px + ux * (fr * l + kneeZ), cz = pz + uz * (fr * l + kneeZ);
              let ok = true;
              for (let sd = -1; sd <= 1 && ok; sd += 2) {
                const kx0 = cx + uz * kneeX * sd, kz0 = cz - ux * kneeX * sd;
                for (let a = 3; a <= 6 && ok; a++) {
                  const o = a * 7, ex = f[o + 3] - f[o], ey = f[o + 4] - f[o + 1], ez = f[o + 5] - f[o + 2], l2 = ex * ex + ey * ey + ez * ez;
                  let t = l2 > 1e-10 ? ((kx0 - f[o]) * ex + (fy - f[o + 1]) * ey + (kz0 - f[o + 2]) * ez) / l2 : 0;
                  t = t < 0 ? 0 : t > 1 ? 1 : t;
                  const qx = kx0 - f[o] - ex * t, qy = fy - f[o + 1] - ey * t, qz = kz0 - f[o + 2] - ez * t, rr = f[o + 6] + 0.10 * rs / 0.7;
                  if (qx * qx + qy * qy + qz * qz < rr * rr) ok = false;
                }
              }
              if (ok) { pick = fr; break; }
            }
            M.frac = pick;
          }
          along = M.frac * l;
          // the top of his trunk under the seat (meleeposes: the rider's pelvis rests over it)
          if (Ba.ch) {
            const yl = f[1] + (f[4] - f[1]) * M.frac, yr = f[8] + (f[11] - f[8]) * M.frac;
            Ba.ch._mountTop = Math.max(yl, yr) + f[6];
            Ba.ch._mountHalfW = halfW; Ba.ch._mountR = f[6];
          }
          seatW = halfW;
          // how far he reaches along his own line, heels to crown (from the pelvis end of the trunk)
          aMin = 1e9; aMax = -1e9;
          for (let o = 0; o < 13 * 7; o += 7) {
            for (let e = 0; e < 6; e += 3) {
              const a = (f[o + e] - px) * ux + (f[o + e + 2] - pz) * uz;
              if (a - f[o + 6] < aMin) aMin = a - f[o + 6];
              if (a + f[o + 6] > aMax) aMax = a + f[o + 6];
            }
          }
          bodyOK = true;
        }
      }
      const tx = bx0 + ux * along, tz = bz0 + uz * along;
      /* THE CLIMB ON (seen from the side and from above: he ran in from the
         man's feet straight up the length of him, standing on his shins,
         his thighs, his belly; stood there turned sideways with a leg held
         out across his arm; then snapped round and was kneeling).
         Nothing took him ROUND the man: the walk went to the seat, which
         is on the man. It goes in three parts, and at no time is a foot
         put on him or his root over him while he stands on both feet.
           1. THE WALK, round him. To a STAND POINT on the floor beside his
              trunk at the seat's station, on the nearer side (the other
              one if something of his lies on that spot and not on the
              other). If the rider is not already out on that side he
              first goes out to a lane beside the body: sideways, when he
              is past the man's feet or head (or is standing on him); round
              the nearer end when he is alongside on the far side. Then
              down the lane. An ordinary walk (1.7 m/s, the legs told so):
              each footfall is tested against the man's parts and a
              swinging foot is lifted over a limb it crosses (the gait).
           2. He turns to face ACROSS the man.
           3. ONE STEP OVER. The far leg is carried over the trunk at the
              height of the highest thing under its path and 9 cm, to the
              kneel's foot spot on the far side (tested, moved to free
              floor); the near foot stays where it stands; over that same
              step his root comes across to the seat and he turns to face
              the head. When the foot is down he lowers onto his knees.
         If the stand point is not reached in time (2 s and the walk's own
         length) he does not kneel through him: the mount is off and the
         blow that was waiting on it is dropped. NPC riders take the same
         path. A man with no parts to read (no rig): straight to the seat,
         as before. */
      const rc = Ba.ch;
      const ddx = tx - p.x, ddz = tz - p.z, dd = Math.hypot(ddx, ddz);
      const yawAlong = Math.atan2(ux, uz);
      if (M.leaving && rc && rc.group) {
        M.leaveT += dt;
        const sd = M.flank, perpX = uz, perpZ = -ux, rs = scaleOf(rc), fy = p.y || 0;
        const off = seatW + 0.28 * rs / 0.7, sa = M.standA != null ? M.standA : along;
        const qx = bx0 + ux * sa + perpX * off * sd, qz = bz0 + uz * sa + perpZ * off * sd;      // where he stood before he stepped over
        rc.mount = false; rc._mountGo = true; rc._mountOn = tch;
        if (M.leaving === 1) {
          // up off his knees first (the kneel lets go of the legs; the feet come back to where they stood astride)
          if ((rc._mountK || 0) < 0.02 || M.leaveT > 1.2) {
            const g = rc.group, yaw = g.rotation.y, cy = Math.cos(yaw), sy = Math.sin(yaw);
            const G = rc._gv, useG = !!(G && G.init && G.w > 0.5 && G.feet && !G.adopt), FTm = rc._mFt;
            const gi = sd > 0 ? 0 : 1;                              // the leg that crossed him
            let fx = p.x, fz = p.z, ok = false;
            if (useG) { fx = G.feet[gi].x; fz = G.feet[gi].z; ok = !G.feet[0].sw && !G.feet[1].sw; }
            else if (FTm) { const o = gi ? 0 : 2; fx = g.position.x + (FTm[o] * cy + FTm[o + 1] * sy) * rs; fz = g.position.z + (-FTm[o] * sy + FTm[o + 1] * cy) * rs; ok = true; }
            if (ok || M.leaveT > 1.6) {
              // down beside the other foot, on the side he came from, a foot's width toward the man's hips
              let lx2 = qx - ux * 0.14 * rs / 0.7, lz2 = qz - uz * 0.14 * rs / 0.7;
              if (BPm && BPm.footSpot && BPm.footSpot(rc, lx2, fy, lz2, yaw, _mfs)) { lx2 = _mfs.x; lz2 = _mfs.z; }
              let top = 0;
              if (BPm && BPm.topAt) for (let k = 1; k <= 5; k++) { const tq = BPm.topAt(rc, fx + (lx2 - fx) * k / 6, fz + (lz2 - fz) * k / 6) - fy; if (tq > top) top = tq; }
              const st = rc._mStep || (rc._mStep = { on: false, init: false, t: 0, dur: 0.5, leg: 0, sx: 0, sz: 0, tx: 0, tz: 0, h: 0, ox: 0, oz: 0 });
              st.on = true; st.init = false; st.t = 0; st.leg = gi ? 0 : 1; st.sx = fx; st.sz = fz; st.tx = lx2; st.tz = lz2;
              st.h = Math.min(0.62 * rs / 0.7, Math.max(0.12, top + 0.09));
              st.dur = 0.55;
              M.leaving = 2; M.rx0 = p.x; M.rz0 = p.z;
            }
          }
        } else {
          // the step back over: his root goes back to the stand point as the foot travels
          const st = rc._mStep, u = st && st.on ? clamp01(st.t / st.dur) : 1, e = clamp01((u - 0.15) / 0.85), e2 = e * e * (3 - 2 * e);
          moveBy(Ba, M.rx0 + (qx - M.rx0) * e2 - p.x, M.rz0 + (qz - M.rz0) * e2 - p.z);
          if (!st || !st.on) { dismount(M); continue; }
        }
        M.lastX = p.x; M.lastZ = p.z;
        continue;
      }
      if (M.fall != null && M.slide < 1) {
        M.fall += dt;
        const u = clamp01((M.fall - 0.06) / 0.50), e = u * u * (3 - 2 * u);
        moveBy(Ba, M.rx0 + (tx - M.rx0) * e - p.x, M.rz0 + (tz - M.rz0) * e - p.z);
        Ba.face(lerpAngle(M.yaw0, yawAlong, e), 1);
        if (rc) { rc._mountGo = true; rc._mountOn = tch; rc.mount = u > 0.12; }
        M.idle = 0;
        if (u >= 1) M.slide = 1;
        M.lastX = p.x; M.lastZ = p.z;
        if (rc && rc.punchT > 0) { const st = strikeOf(M.a); if (st) rc.punchT = Math.max(rc.punchT, st.dur + 0.001); }
        continue;
      }
      if (M.slide < 1 && bodyOK && rc && rc.group) {
        // (may end this frame at once: a man already at the seat, see below; the seated branch takes him next frame)
        const perpX = uz, perpZ = -ux;                               // to the rider's LEFT of the trunk's line, once he faces the head
        const ra = (p.x - bx0) * ux + (p.z - bz0) * uz, rl = (p.x - bx0) * perpX + (p.z - bz0) * perpZ;
        const rs = scaleOf(rc), fy = p.y || 0;
        // (0.28 out from his side: standing across him the rider's toes point AT him, a foot's length
        // ahead of the ankle; at 0.17 they were 5 cm in his ribs while he stood there)
        const off = seatW + 0.28 * rs / 0.7, lane = off + 0.10;
        if (M.flank == null) {
          /* WHERE HE STANDS. Beside the trunk, on floor that nothing of the
             man lies on: both of the rider's feet go there (three probes,
             a foot's width apart along him). The nearer side at the seat's
             station first, then a hand's length toward his hips or his
             head on that side, then the same on the other side; an
             outflung arm on the nearer side sends him to a clear station
             or round to the other. (It used to probe one point, and stood
             him on the arm.) If nowhere is clear: the nearer side, and
             his feet are put down beside what lies there. */
          let sd = rl >= 0 ? 1 : -1, sa = along, found = false;
          if (BPm && BPm.topAt) {
            for (let q = 0; q < 6 && !found; q++) {
              const sg = q < 3 ? sd : -sd, da = q % 3 === 0 ? 0 : q % 3 === 1 ? -0.16 : 0.16;
              let clear = true;
              for (let k = -1; k <= 1 && clear; k++) {
                const a1 = along + da + k * 0.12;
                if (BPm.topAt(rc, bx0 + ux * a1 + perpX * off * sg, bz0 + uz * a1 + perpZ * off * sg) > fy + 0.06) clear = false;
              }
              if (clear) { sd = sg; sa = along + da; found = true; }
            }
          }
          M.flank = sd; M.standA = sa; M.stage = 0; M.walkT = 0;      // (M.side is the punching hand: this is which side of him)
          M.budget = 2.0 + (Math.abs(rl - sd * off) + Math.abs(ra - sa) + (rl * sd < 0 ? 2 * off : 0)) / 1.4;
          /* ALREADY AT THE SEAT (he was on him a moment ago: the mount lapsed
             between two blows and this is the next one): he goes back down
             where he is. Starting the walk again from on top of the man
             took him off sideways through the man's ribs and arm and round
             again. */
          if (Math.abs(rl) < off * 0.6 && Math.abs(ra - along) < 0.3) M.slide = 1;
        }
        const sd = M.flank;
        const yawAcross = Math.atan2(-perpX * sd, -perpZ * sd);
        if (M.slide >= 1) {
          // (already there)
        } else if (M.stage === 0) {
          M.walkT += dt;
          // where to next: the stand point, or the way round to it
          let ga = M.standA, gl = sd * off, last = true;
          if (rl * sd < off - 0.04) {
            last = false;
            if (ra < aMin - 0.15 || ra > aMax + 0.15 || Math.abs(rl) < off) { ga = ra; gl = sd * lane; }   // clear of his ends, or on him: straight out to the lane
            else { ga = ra - aMin < aMax - ra ? aMin - 0.35 : aMax + 0.35; gl = rl; }                    // alongside on the far side: round the nearer end
          }
          const gx = bx0 + ux * ga + perpX * gl - p.x, gz = bz0 + uz * ga + perpZ * gl - p.z, gd = Math.hypot(gx, gz);
          const stp = Math.min(gd, 1.7 * dt);
          if (gd > 1e-4) moveBy(Ba, gx / gd * stp, gz / gd * stp);
          rc._verbWalk = CBZ.now || 0;
          if (gd > 0.15) Ba.face(Math.atan2(gx, gz), Math.min(1, dt * 8));
          if (last && gd - stp < 0.06) M.stage = 1;
          else if (M.walkT > M.budget) { V.cancelStrike(M.a); dismount(M); continue; }
        } else if (M.stage === 1) {
          // across him, both feet down, then the step
          M.walkT += dt;
          Ba.face(yawAcross, Math.min(1, dt * 9));
          let dyw = (yawAcross - rc.group.rotation.y) % TAU;
          if (dyw > Math.PI) dyw -= TAU; else if (dyw < -Math.PI) dyw += TAU;
          const G = rc._gv, useG = !!(G && G.init && G.w > 0.5 && G.feet && !G.adopt), FTm = rc._mFt;
          const gi = sd > 0 ? 0 : 1;                                // the leg that crosses: his right (gait foot 0) from the left side, his left from the right
          const swing = useG && (G.feet[0].sw || G.feet[1].sw);
          const stepping = !!(rc._mStep && rc._mStep.on);
          /* BOTH FEET STAND CLEAR OF HIM FIRST. The stand point is the
             root's; a foot left ahead of it (the lead foot of a stance, the
             last stride of the walk in) is nearer the man than that, and
             the shin over it leans into his side when the hips cross. A
             foot whose ankle is less than a shin's thickness and 4 cm from
             his side is stepped back level with the root, one at a time,
             before the leg goes over. */
          let early = false;
          if (Math.abs(dyw) < 0.2 && !swing && !stepping && (useG || FTm) && (M.pre || 0) < 2) {
            const g = rc.group, yaw = g.rotation.y, cy = Math.cos(yaw), sy = Math.sin(yaw);
            const need = seatW + 0.125 * rs / 0.7;
            for (let j = 0; j < 2 && !early; j++) {
              let ax, az;
              if (useG) { ax = G.feet[j].x; az = G.feet[j].z; }
              else { const o = j ? 0 : 2; ax = g.position.x + (FTm[o] * cy + FTm[o + 1] * sy) * rs; az = g.position.z + (-FTm[o] * sy + FTm[o + 1] * cy) * rs; }
              const fa2 = (ax - bx0) * ux + (az - bz0) * uz, fl2 = ((ax - bx0) * perpX + (az - bz0) * perpZ) * sd;
              if (fl2 >= need) continue;
              const st = rc._mStep || (rc._mStep = { on: false, init: false, t: 0, dur: 0.5, leg: 0, sx: 0, sz: 0, tx: 0, tz: 0, h: 0, ox: 0, oz: 0 });
              st.on = true; st.init = false; st.t = 0; st.leg = j ? 0 : 1; st.sx = ax; st.sz = az;
              st.tx = bx0 + ux * fa2 + perpX * off * sd; st.tz = bz0 + uz * fa2 + perpZ * off * sd;
              st.h = 0.07 * rs / 0.7; st.dur = 0.28;
              M.pre = (M.pre || 0) + 1; early = true;
            }
          }
          if (early || stepping) {
            // (a foot is on its way back)
          } else if (Math.abs(dyw) < 0.2 && !swing && (useG || FTm)) {
            const g = rc.group, yaw = g.rotation.y, cy = Math.cos(yaw), sy = Math.sin(yaw);
            let fx, fz;
            if (useG) { fx = G.feet[gi].x; fz = G.feet[gi].z; }
            else { const o = gi ? 0 : 2; fx = g.position.x + (FTm[o] * cy + FTm[o + 1] * sy) * rs; fz = g.position.z + (-FTm[o] * sy + FTm[o + 1] * cy) * rs; }
            /* WHERE THE LEG COMES DOWN. On the far side at the kneel's own
               foot spot (entities/meleeposes.js mountFootOut: the foot lands
               once and kneels there), never nearer his side than a shin's
               thickness and 4 cm. If something of his lies there (the arm
               along his far side), further OUT from him, then a hand toward
               his hips or his head; never back in.
               It used to be handed to the foot-spot finder, which moves a
               foot off a body toward the stepper's own ROOT: and the root
               was still on the near side. A spot on his far arm was moved
               back across him, and the ankle came down 14 cm from his
               centre line, inside his trunk (measured: 13 cm deep), to be
               slid out again during the kneel. */
            const MPk = MPf();
            const wMin = seatW + 0.125 * rs / 0.7;
            const wFoot = Math.max(wMin + 0.035, MPk && MPk.mountFootOut ? MPk.mountFootOut(rc) : 0.33 * rs / 0.7);
            let lx2 = tx - perpX * wFoot * sd, lz2 = tz - perpZ * wFoot * sd;
            if (BPm && BPm.topAt) {
              let found = false;
              for (let q = 0; q < 12 && !found; q++) {
                const w = wFoot + 0.06 * ((q / 3) | 0), da = q % 3 === 0 ? 0 : q % 3 === 1 ? -0.12 : 0.12;
                const cx = tx + ux * da - perpX * w * sd, cz = tz + uz * da - perpZ * w * sd;
                // (the ankle and the ball of the foot, as it will point once he faces the head; a shin's clearance)
                if (BPm.topAt(rc, cx, cz, 0.11 * rs / 0.7) > fy + 0.05) continue;
                if (BPm.topAt(rc, cx + ux * 0.12 * rs / 0.7, cz + uz * 0.12 * rs / 0.7, 0.07 * rs / 0.7) > fy + 0.05) continue;
                lx2 = cx; lz2 = cz; found = true;
              }
            }
            let top = 0;
            if (BPm && BPm.topAt) for (let k = 1; k <= 5; k++) { const tq = BPm.topAt(rc, fx + (lx2 - fx) * k / 6, fz + (lz2 - fz) * k / 6) - fy; if (tq > top) top = tq; }
            const st = rc._mStep || (rc._mStep = { on: false, init: false, t: 0, dur: 0.5, leg: 0, sx: 0, sz: 0, tx: 0, tz: 0, h: 0, ox: 0, oz: 0 });
            st.on = true; st.init = false; st.t = 0; st.leg = gi ? 0 : 1; st.sx = fx; st.sz = fz; st.tx = lx2; st.tz = lz2;
            st.h = Math.min(0.62 * rs / 0.7, Math.max(0.12, top + 0.09));
            st.dur = 0.55;
            M.stage = 2; M.rx0 = p.x; M.rz0 = p.z; M.yaw0 = yaw;
          } else if (M.walkT > M.budget + 1.2) { V.cancelStrike(M.a); dismount(M); continue; }
        } else {
          // the step over: the root comes across to the seat and he turns to the head as the foot travels
          const st = rc._mStep, u = st && st.on ? clamp01(st.t / st.dur) : 1, e = clamp01((u - 0.15) / 0.85), e2 = e * e * (3 - 2 * e);
          moveBy(Ba, M.rx0 + (tx - M.rx0) * e2 - p.x, M.rz0 + (tz - M.rz0) * e2 - p.z);
          Ba.face(lerpAngle(M.yaw0, yawAlong, e2), 1);
          if (!st || !st.on) M.slide = 1;
        }
      } else if (M.slide < 1) {
        // (no parts to plan round: to the seat)
        const stp = Math.min(dd, 1.7 * dt);
        if (dd > 1e-4) moveBy(Ba, ddx / dd * stp, ddz / dd * stp);
        if (rc) rc._verbWalk = CBZ.now || 0;
        M.walkT = (M.walkT || 0) + dt;
        Ba.face(yawAlong, Math.min(1, dt * 7));
        if (dd - stp < 0.05 || M.walkT > 1.8) M.slide = 1;
      } else {
        const k = 1 - Math.exp(-dt * 30);
        moveBy(Ba, ddx * k, ddz * k);
        Ba.face(yawAlong, Math.min(1, dt * 12));
      }
      M.lastX = p.x; M.lastZ = p.z;
      if (Ba.ch) {
        Ba.ch._mountGo = true; Ba.ch.mount = M.slide >= 1; Ba.ch._mountOn = tch;
        if (M.slide < 1 || (Ba.ch._mountK || 0) < 0.85) {
          const st = strikeOf(M.a);
          if (st && !st.kick && Ba.ch.punchT > 0) Ba.ch.punchT = Math.max(Ba.ch.punchT, st.dur + 0.001);
        }
      }
    }
  }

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
  /* THE FIGHTER (the AI brain that decides the next beat of an exchange) and
     the group around a man moved to systems/melee.js (CBZ.melee), which
     publishes V.fighter. This file is HOW a blow lands, not who throws it. */
  function telegraphOfRig(ch, out) {
    if (!ch || !(ch.punchT > 0 || ch.kickT > 0)) return null;
    const MP = MPf();
    const kick = !(ch.punchT > 0);
    const dur = kick ? (ch.kickDur || 0.5) : (ch.punchDur || 0.3);
    const tt = kick ? ch.kickT : ch.punchT;
    const prog = clamp01(1 - tt / dur);
    out.kind = kick ? ch.kickKind : ch.punchKind;
    out.prog = prog; out.dur = dur;
    out.impactIn = ((kick ? MP.kickImpactP : MP.BEAT.impact) - prog) * dur;
    out.n = ch._mSwingN || 0;
    return out;
  }
  // what the man in front of you is throwing (null = nothing): read off his rig
  V.telegraphOf = function (t, out) { const B = bod(t); return telegraphOfRig(B && B.ch, out || { kind: null, prog: 0, dur: 0, impactIn: 0, n: 0 }); };
  V.strikeClock = function () { return clock; };

  if (CBZ.onUpdate) CBZ.onUpdate(86, update);
  /* THE FRAME IN WHICH IT LANDS. At a thing that does not give (a door, a wall) the limb must be seen out to its
     whole length against it. It starts back the moment after, and on a slower screen one step of the clock went over
     that moment: the fist was never nearer than a hand. The step that would pass it ends on it. Before physics (10)
     animates the player. */
  if (CBZ.onUpdate) CBZ.onUpdate(9.95, function (dt) {
    const S = strikeOf(CBZ.player), ch = S && S.Ba && S.Ba.ch, MP = CBZ.meleePoses; if (!ch || !MP || !(S.wall || S.opts && S.opts.at) || S.landed && S.wall) return;
    const T = S.kick ? "kickT" : "punchT", rem = (S.kick ? ch.kickDur * (1 - MP.kickImpactP) : ch.punchDur * (1 - MP.BEAT.impact)) - 1e-7;
    if (ch[T] > rem) ch[T] = Math.max(ch[T], rem + (CBZ.feelDt != null ? CBZ.feelDt : dt));
  });
})();
