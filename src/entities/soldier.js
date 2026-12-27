/* ============================================================
   entities/soldier.js — CBZ.soldier, HOW A SOLDIER MOVES.

   The human (entities/character.js) already walks, runs, crouches, goes
   prone, vaults and falls; entities/gait.js plants its feet. What it did not
   have is the vocabulary of a man carrying a rifle in a fight: how he holds it
   when nobody is in front of him and when somebody might be, how he hides
   behind a wall and looks over it, how he crosses open ground, reloads on the
   move, throws a grenade, takes a round in the leg and keeps going. This file
   is that vocabulary, on the one shared body, so NPC War's armies, the
   President's soldiers, a survival bot and a gun-game bot all move the same
   way. A soldier is a person with a state record (ch.soldier) and a few verbs.

   STATE (set by whoever runs the soldier; every field optional)
     ch.soldier = {
       carry:  "low" | "high" | "patrol" | null   how the rifle is held when
               he is not aiming it (low ready / high ready / slung patrol)
       stance: "stand" | "crouch" | "kneel" | "prone" | "rush"   (rush = the
               low, fast crouch-run of a bound; an armed man who crouches and
               stands still goes down on one knee)
       cover:  null | { low: true (a waist wall: down behind it) | false (a
               corner / full wall), side: -1 | 1 (which way he leans out),
               peek: 0..1 (how far he is out looking), blind: bool (gun up
               over / around it, body still behind), h: a low wall's height
               over his feet (m), so he comes up no further than he must }
       arms:   true: there is a gun in his hands
       ready:  true: he is in it: feet apart, knees soft, behind the gun
       duck:   0..1 how far he makes himself small (rounds coming in)
       wade:   0..1 how deep he is in water (1: to the hip); over: true: his
               gun held over his head, not across his chest
       late:   true: another pass has his arms after this one (the city's gun
               discipline, systems/actorweapons.js): no carry here, and the
               reload's hand waits for late()
     }
   VERBS (one-shot, upper body unless said; legs keep walking)
     CBZ.soldier.reload(ch)                 mag out, fresh mag from the pouch,
                                            seat, slap, charge — on the move
     CBZ.soldier.throwGrenade(ch, o)        wind-up, release, follow-through;
                                            o.onRelease() fires at release
     CBZ.soldier.hit(ch, o)                 a round lands: flinch and keep
                                            going / stumble / go down (o.sev
                                            0..1, o.dirX/dirZ world direction
                                            the round TRAVELLED, o.zone)
     CBZ.soldier.wound(ch, zone, sev)       what the hit leaves: a limp, a
                                            dead arm, hunched over a gut wound,
                                            both legs gone = he crawls
     CBZ.soldier.dive(ch)                   the end of a bound: lunge, hands
                                            out, down onto the chest (prone)
     CBZ.soldier.kick(ch, k)                his gun went off (0..1 how hard)
     CBZ.soldier.vault(ch, o)               over a low wall: the shared
                                            traversal pose with this body's
                                            hands on the top (o: ledgeX/ledgeZ/
                                            top/dirX/dirZ/dur)
     CBZ.soldier.rooted(ch)                 he is on his knee or getting up off
                                            it: a mover waits for him
     CBZ.soldier.sunk(ch)                   metres his shoulders are below where
                                            they are when he stands straight
     CBZ.soldier.folded(ch)                 bent, kneeling, leaning out or flat
   Hooks (character.js animChar calls them): pre(ch, dt) at the top (stance
   flags, clocks), pose(ch, dt, moving, J, speed) late in the locomotion branch
   (arms, torso), kneel(ch, dt, J, kb) in the kneeling branch, crawl(...) inside
   the prone branch. late(ch, dt) is for whoever writes the arms afterwards.

   Rig conventions (entities/character.js): model faces +Z; la is the arm on
   +X (physical left), ra on -X (physical right); negative rotation.x swings
   a limb forward; elbows fold negative; for la +z swings the hand out, for ra
   -z does; body.rotation.y > 0 brings the RIGHT shoulder forward.
============================================================ */
(function () {
  "use strict";
  const W = typeof window !== "undefined" ? window : globalThis;
  const CBZ = W.CBZ;
  if (!CBZ) return;
  const THREE = W.THREE;

  const PI = Math.PI;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const damp = (c, t, r, dt) => c + (t - c) * (1 - Math.exp(-r * dt));
  const bump = (a, b, x) => Math.sin(PI * clamp01((x - a) / (b - a)));   // 0 -> 1 -> 0 over [a, b]

  /* ---- THE CARRIES, as joint targets (no gun in the hand: a baked crowd, a
     body whose gun the hold solver can't take). With a real gun in the right
     fist the hold solver (systems/actorweapons.js CBZ.gunHold.carry) puts
     both hands ON it instead. [shoulder x, y, z, protraction, elbow] */
  const CARRY = {
    low:    { ra: [-0.58, 0.10, 0.16, 0.06, -1.12], la: [-0.92, -0.26, -0.36, 0.14, -0.74] },
    lowc:   { ra: [-0.72, 0.10, 0.16, 0.06, -1.10], la: [-1.02, -0.26, -0.36, 0.15, -0.70] },
    high:   { ra: [-0.86, 0.12, 0.20, 0.06, -1.78], la: [-1.24, -0.30, -0.40, 0.16, -1.22] },
    patrol: { ra: [-0.34, 0.08, 0.16, 0.04, -1.20], la: [-0.62, -0.22, -0.34, 0.10, -0.98] },
    // a drone pilot: both hands together in front of the chest on the radio
    // or the ground station (src/battle/drones.js; no rifle in the hands)
    fpv:    { ra: [-0.52, 0.20, 0.34, 0.06, -1.52], la: [-0.52, -0.20, -0.34, 0.06, -1.52] },
  };
  function setArm(part, low, A, k, dt, rate) {
    if (!part) return;
    const r = rate || 14, R = part.rotation;
    // (one Euler write per joint: each channel write re-derives the quaternion)
    R.set(damp(R.x, lerp(R.x, A[0], k), r, dt), damp(R.y, lerp(R.y, A[1], k), r, dt), damp(R.z, lerp(R.z, A[2], k), r, dt));
    part.position.z = damp(part.position.z, lerp(part.position.z, A[3], k), r, dt);
    if (low) {
      const L = low.rotation;
      L.set(damp(L.x, lerp(L.x, A[4], k), r, dt), damp(L.y, 0, 12, dt), damp(L.z, 0, 12, dt));
    }
  }
  // the rifle in the right fist, if there is one (systems/actorweapons.js socket)
  function gunOf(ch) {
    const s = ch.sockets && (ch.sockets.thirdPersonWeapon || ch.sockets.weapon);
    if (!s) return null;
    const kids = s.children;
    for (let i = 0; i < kids.length; i++) {
      const o = kids[i];
      if (o.visible !== false && o.userData && o.userData.weaponId && !o.userData.weaponMelee) return o;
    }
    return null;
  }

  /* EVERY ADDITIVE TOUCH IS BACKED OUT NEXT FRAME. A delta added onto a
     channel that the next frame damps FROM compounds (the damp only takes a
     share of it back each frame): the crawl's reach wound the shoulder round
     behind the back in a third of a second. So each one is recorded here and
     subtracted at the top of the next animChar (pre), before any writer
     reads the channel — the same bookkeeping as the hip lock's. */
  function add(ch, obj, prop, v) {
    if (!obj || !v) return;
    obj[prop] += v;
    const L = ch._sDL || (ch._sDL = []);
    L.push(obj, prop, v);
  }
  function undo(ch) {
    const L = ch._sDL;
    if (!L || !L.length) return;
    for (let i = L.length - 3; i >= 0; i -= 3) L[i][L[i + 1]] -= L[i + 2];
    L.length = 0;
  }
  function st(ch) { return ch.soldier || null; }
  function act(ch) { return ch._sAct && ch._sAct.on ? ch._sAct : null; }
  function start(ch, kind, dur, extra) {
    const A = ch._sAct || (ch._sAct = {});
    A.on = true; A.kind = kind; A.t = 0; A.dur = dur; A.fired = false;
    A.onRelease = null; A.sev = 0; A.dx = 0; A.dz = 1; A.side = 1;
    if (extra) Object.assign(A, extra);
    return A;
  }

  /* ---- PRE: top of animChar. Stance -> the rig's own flags, clocks. ------ */
  function pre(ch, dt) {
    undo(ch);
    const S = st(ch);
    const A = act(ch);
    if (A) {
      A.t += dt;
      if (A.kind === "throw" && !A.fired && A.t >= A.dur * 0.42) { A.fired = true; if (typeof A.onRelease === "function") { try { A.onRelease(ch); } catch (e) { /* the caller's */ } } }
      if (A.kind === "dive" && A.t >= A.dur * 0.24 && !A.down) {
        A.down = true;
        if (S) S.stance = "prone"; else ch.pronePose = true;
      }
      if (A.kind === "vault" && ch.traversePose && ch.traversePose._soldier) {
        ch.traversePose.t = clamp01(A.t / A.dur);
      }
      if (A.t >= A.dur) {
        A.on = false;
        if (A.kind === "vault" && ch.traversePose && ch.traversePose._soldier) ch.traversePose = null;
      }
    }
    // wounds heal on their clocks
    const ah = ch._sArmHurt; if (ah && (ah.t -= dt) <= 0) ch._sArmHurt = null;
    const th = ch._sTorsoHurt; if (th && (th.t -= dt) <= 0) ch._sTorsoHurt = null;
    if (ch._sKick) { ch._sKick *= Math.exp(-13 * dt); if (ch._sKick < 0.01) ch._sKick = 0; }
    if (ch._sRl && !(A && A.kind === "reload")) { if (CBZ.gunReload) CBZ.gunReload.pose(ch._sRl, -1); ch._sRl = null; }
    const wet = S ? clamp01(S.wade || 0) : 0;
    ch.wade = wet > 0 || ch.wade > 0.02 ? damp(ch.wade || 0, wet, 7, dt) : 0;
    if (!S) {
      ch._proneFast = A && A.kind === "dive" ? 1 : 0;
      if (ch._sDuck) ch._sDuck = 0;
      if (ch._sR) { ch._sR = ch._sOver = 0; if (ch.fightLow < 0) ch.fightLow = 0; }
      if (ch._sKn) knee(ch, false, false, dt);
      if (ch._sLies) { ch._sLies = false; ch.crouch = ch.pronePose = false; }        // (low because he was told to: nobody tells him now)
      return;
    }
    const cover = S.cover;
    const stance = S.stance || "stand";
    // a low wall is crouched behind unless he is up over it looking
    const coverLow = cover && cover.low !== false && !(cover.peek > 0.5) && !cover.blind;
    const low = stance === "crouch" || stance === "rush" || !!coverLow;
    const duck = clamp01(Math.max(S.duck || 0, coverLow && S.arms ? 1 : 0));
    ch._sDuck = damp(ch._sDuck || 0, duck, duck > (ch._sDuck || 0) ? 13 : 4, dt);
    if (ch._sDuck < 0.005) ch._sDuck = 0;
    const spd = ch._abSpd || 0;
    ch._sStill = spd < (ch._sKn ? 0.55 : 0.3) ? (ch._sStill || 0) + dt : 0;
    if (stance === "prone" && ch._sKn > 0 && ch.model && CBZ.charProneSink) {       // (from the knee onto his belly: on down from where his hips are)
      ch._proneB = Math.max(ch._proneB || 0, clamp01(-ch.model.position.y / (CBZ.charProneSink(ch) || 0.5)));
      ch._sKn = ch.kneelB = 0; ch.postureSink = null;
    }
    const up = stance !== "prone" && !ch._sLegsGone && ch._proneB > 0.12;               // (off his belly he comes up into a crouch, and out of that onto a knee)
    if (S.arms || ch._sKn) knee(ch, !!S.arms && !up && stance !== "rush" && (low || stance === "kneel") && ch._sStill > (ch._sKn ? 0 : 0.08) && !ch._sLegsGone && !ch.legGone && !(ch.fall && ch.fall.on) && !(A && (A.kind === "dive" || A.kind === "vault" || A.kind === "stumble")), low, dt);
    ch.crouch = (low || up && stance === "kneel") && !(ch._sKn > 0) || !!ch._sLegsGone;
    ch.pronePose = stance === "prone" || !!ch._sLegsGone;
    ch._sLies = ch.crouch || ch.pronePose;
    ch._proneFast = A && A.kind === "dive" ? 1 : 0;
  }

  /* ---- ONE KNEE. A man with a gun who gets low and stays there is on his
     knee, the other foot out in front of him: it is steady and he is up off it
     in a second. Both feet under him and nothing on the floor is a chair that is
     not there. The legs are the rig's own kneel (character.js, ch.kneelB); this
     is only when, how fast, and how far down he sits on that heel. */
  const DOWN_S = 0.40, UP_S = 0.24, FROM_CROUCH = 0.58;      // (a crouch is that much of the way down)
  function sinkAt(ch, k) {
    const MV = CBZ.moves, e = sstep(0, 1, k);
    if (!MV || !MV.kneelLegs) return 0;
    return MV.kneelLegs(ch, ch._kneelSol || (ch._kneelSol = {})).sink * e * (1 + 0.42 * (ch._sDuck || 0)) - lowBy(ch, 0) * scaleOf(ch) * (1 - e);
  }
  // how much lower than upright he stands behind his gun (rig units), m: how much of him is on the move
  function lowBy(ch, m) {
    const s = 1 - m;
    return (ch._sR || 0) * (Math.max(0.075 * s + 0.045 * m, (ch._sOver || 0) * s) + 0.20 * (ch._sDuck || 0));
  }
  // a crouch has his hips down on the body, a knee has them down on the model: one takes over from the other at one height
  function swap(ch, y) {
    const m = ch.model, b = ch.body;
    if (!m || !b) return;
    b.position.y += (m.position.y - y) / scaleOf(ch); ch.bob = b.position.y - (ch._hipCompY || 0);
    m.position.y = y;
  }
  function knee(ch, want, low, dt) {
    let k = ch._sKn || 0;
    if (want) {
      if (!k && ch._cb > 0.02) { k = FROM_CROUCH * clamp01(ch._cb); swap(ch, sinkAt(ch, k)); }
      k = Math.min(1, k + dt / DOWN_S);
    } else {
      if (!k) return;
      k -= dt / UP_S;
      if (low && k <= FROM_CROUCH) { ch._cb = ch._cbY = 1; k = 0; swap(ch, ch._mMy || 0); }
      if (k < 0) k = 0;
    }
    // something else has him all at once (he is going down): out of the pose he is drawn in
    if (ch.fall && ch.fall.on) {
      if (CBZ.rigEase && ch.group) CBZ.rigEase(ch, ch.group);
      k = 0;
      if (ch._seatSunk && ch.model) { ch._mMy = ch.model.position.y; ch._mMz = ch.model.position.z; ch._seatSunk = 0; }
    }
    // up again: he stands on the feet he rose on
    if (!k && ch._sKn && !low && ch._gv && !(ch.fall && ch.fall.on)) { ch._gv.init = false; ch._gv.w = 1; ch._gFeetNow = true; }
    ch._sKn = k;
    ch.kneelB = k;
    if (k > 0 && CBZ.moves && CBZ.moves.kneelLegs) ch.postureSink = sinkAt(ch, k);
    else { ch._sKn = 0; ch.kneelB = 0; ch.postureSink = null; }
  }
  function rooted(ch) { return !!(ch && ch._sKn > 0.12); }
  function scaleOf(ch) { return (ch.group && ch.group.userData && ch.group.userData.humanScale) || 0.7; }
  function sunk(ch) {
    const b = ch && ch.body;
    return b ? (ch._sLow || 0) + (0.70 * (1 - Math.cos(b.rotation.x)) - Math.min(0, b.position.y - (ch._hipCompY || 0))) * scaleOf(ch) : 0;
  }

  /* ---- POSE: late in the locomotion branch (after the gait's arms and the
     torso's bob/lean/sway, before the falls). Everything is a damp toward
     an absolute target or a delta the next frame's locomotion overwrites. */
  const _p = THREE ? new THREE.Vector3() : null, _q = THREE ? new THREE.Quaternion() : null;
  // up off his belly: on both knees first, the shins along the ground behind him, until his hips are high enough
  // for a foot to come through under them (swung straight under him the legs went half a metre into the ground)
  function offBelly(ch, P, J, dt) {
    const f = ch.profile, up = (f && f.legUp) || 0.48;
    if (!P.ll || !P.rl || !J.ll || !J.rl || !ch.model) return;
    const c = (P.ll.position.y + ch.model.position.y / scaleOf(ch) - 0.20) / up, w = (1 - sstep(1.0, 1.35, c)) * (dt ? 1 - sstep(0.85, 0.98, ch._proneB) : 1);
    if (!(w > 0)) return;
    const a = c < 1 ? Math.acos(Math.max(0, c)) : 0, th = Math.min(1.46, a + (dt ? 0.16 : 0.40)), wt = dt ? w * (1 - Math.exp(-26 * dt)) : w, wk = dt ? w * 0.6 : w;
    for (const k of ["ll", "rl"]) {
      const t = P[k].rotation, n = J[k].rotation;
      t.x += (th - t.x) * wt; n.x += (Math.min(2.4, Math.PI / 2 - (dt ? t.x : a) + (dt ? 0.25 : 0.5)) - n.x) * wk;
    }
  }
  function pose(ch, dt, moving, J, speed) {
    const S = st(ch), A = act(ch);
    const P = ch.parts || {};
    const aimed = ch.aimingPose || ch._aimHold > 0 || ch.surrender || ch.handsUp || ch.cuffed;
    let carryK = 0;
    ch._sLow = 0;
    if (S && S.arms) braced(ch, S, dt, moving, speed, aimed);
    // ---- THE CARRY ----
    const mode0 = S && S.carry;
    if (mode0 && !aimed && !(A && (A.kind === "throw"))) {
      const mode = mode0 === "low" && ch.crouch ? "lowc" : mode0;
      const prop = mode === "fpv" ? null : gunOf(ch);
      let held = false;
      if (prop && CBZ.gunHold && CBZ.gunHold.carry) { try { held = CBZ.gunHold.carry(ch, prop, mode); } catch (e) { held = false; } }
      if (!held) {
        const C = CARRY[mode] || CARRY.low;
        setArm(P.ra, J.ra, C.ra, 1, dt, 14);
        setArm(P.la, J.la, C.la, 1, dt, 14);
        // a man in a plate carrier or a chest rig carries the rifle out over it
        // (entities/combatkit.js: how far his kit stands proud of his chest)
        const kd = ch._combatKit && ch._combatKit.chestDepth;
        if (kd) { add(ch, P.ra && P.ra.rotation, "x", -kd); add(ch, P.la && P.la.rotation, "x", -kd); }
        // the rifle rides the stride: a hair of bounce, never a swing
        if (moving) {
          const b = Math.sin((ch.phase || 0) * 2) * 0.025 * Math.min(1, speed / 3);
          add(ch, P.ra && P.ra.rotation, "x", b); add(ch, P.la && P.la.rotation, "x", b);
        }
      }
      carryK = 1;
      // a man carrying a rifle does not swing his shoulders through the stride
      if (moving && ch.body) add(ch, ch.body.rotation, "y", -0.65 * ch.body.rotation.y);
    }

    if (ch.wade > 0) wading(ch, ch.wade, speed);
    if (ch._proneB > 0.02 && !ch.pronePose && ch !== CBZ.playerChar) offBelly(ch, P, J);
    // ---- STANCE: the rush (a bound's low run): folded over the rifle, his eyes up
    if (S && S.stance === "rush" && ch.body) {
      const q = Math.min(1, speed / 3);
      if (CBZ.spine) CBZ.spine.ask(ch, 1);
      add(ch, ch.body.rotation, "x", 0.34 * q);
      if (ch.neck) add(ch, ch.neck.rotation, "x", -0.22 * q);
    }

    // ---- COVER ----
    const cover = S && S.cover;
    if (cover && S.arms) { ch._sPeek = damp(ch._sPeek || 0, clamp01(cover.peek || 0), 7, dt); corner(ch, cover, dt); }
    else if (cover && ch.body) {
      const k = ch._sCovK = damp(ch._sCovK || 0, 1, 8, dt);
      const peek = ch._sPeek = damp(ch._sPeek || 0, clamp01(cover.peek || 0), 7, dt);
      const side = cover.side < 0 ? -1 : 1;
      if (cover.low !== false) {
        // behind a waist wall: shoulders tucked down, the back rounded toward
        // the wall; peeking he comes UP over it (the crouch eases off in pre)
        add(ch, ch.body.rotation, "x", (0.10 - 0.08 * peek) * k);
        if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x, 0.10 * (1 - peek), 8, dt);
      } else {
        // a corner: the body stays on its side of the edge and LEANS out from
        // the hips (the feet stay planted: the gait holds them), the head
        // comes upright again so the eyes are level
        add(ch, ch.body.rotation, "z", -side * 0.30 * peek * k);
        add(ch, ch.body.position, "x", side * 0.10 * peek * k);
        if (ch.neck) ch.neck.rotation.z = damp(ch.neck.rotation.z, side * 0.18 * peek, 9, dt);
      }
      if (cover.blind) {
        // BLIND FIRE: the gun goes up over the wall (or out round the corner)
        // at arm's length while the body stays behind it
        const bk = ch._sBlind = damp(ch._sBlind || 0, 1, 10, dt);
        if (cover.low !== false) {
          setArm(P.ra, J.ra, [-2.45, 0.05, 0.10, 0.10, -0.30], bk, dt, 16);
          setArm(P.la, J.la, [-2.35, -0.10, -0.18, 0.10, -0.55], bk, dt, 16);
          add(ch, ch.body.rotation, "x", 0.12 * bk);
        } else {
          setArm(P.ra, J.ra, [-1.45, side < 0 ? 0.10 : -0.10, side < 0 ? -0.75 : 0.35, 0.10, -0.18], bk, dt, 16);
          setArm(P.la, J.la, [-0.55, 0, -0.10, 0, -1.10], bk, dt, 12);
        }
      } else ch._sBlind = 0;
    } else { ch._sCovK = 0; ch._sPeek = 0; }

    // ---- WOUNDS (upper body) ----
    const th = ch._sTorsoHurt;
    if (th && ch.body) {
      // hunched over it, a hand pressed to it
      const sv = clamp01(th.sev);
      add(ch, ch.body.rotation, "x", 0.30 * sv);
      if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x, 0.18 * sv, 8, dt);
      if (!carryK || sv > 0.6) setArm(P.la, J.la, [-0.62, -0.20, -0.62, 0.08, -1.55], sv, dt, 10);
    }
    const ah = ch._sArmHurt;
    if (ah) {
      // the hit arm hangs, held in against the body; a rifle is carried by the other one
      const sv = clamp01(ah.sev);
      const part = ah.side < 0 ? P.ra : P.la, low = ah.side < 0 ? J.ra : J.la;
      setArm(part, low, [-0.10, 0, ah.side < 0 ? 0.06 : -0.06, 0, -0.55], sv, dt, 10);
    }

    if (ch._sKick && ch.body) kicked(ch, P);

    // the throw turned the head to the target: it comes back after
    if (ch._sNeckY && !(A && A.kind === "throw") && ch.neck) {
      ch.neck.rotation.y = damp(ch.neck.rotation.y, 0, 8, dt);
      if (Math.abs(ch.neck.rotation.y) < 0.01) { ch.neck.rotation.y = 0; ch._sNeckY = 0; }
    }
    // ---- ONE-SHOT VERBS ----
    if (A) {
      const u = clamp01(A.t / A.dur);
      if (A.kind === "reload") { if (!(S && S.late)) reloadPose(ch, A, u, dt, J); }
      else if (A.kind === "throw") throwPose(ch, A, u, dt, J);
      else if (A.kind === "flinch" || A.kind === "stumble") hitPose(ch, A, u, dt, J);
      else if (A.kind === "dive") divePose(ch, A, u, dt, J);
    }
  }

  /* ---- IN WATER ------------------------------------------------------------
     To the thigh, a man hauls each leg up out of it and over (the gait lifts
     them: ch.wade), throws his weight on the one that stands and works his
     whole trunk round to drag the other through; elbows and gun out of the wet. */
  function wading(ch, w, speed) {
    const b = ch.body, m = Math.min(1, speed / 0.8), s = Math.sin(ch.phase || 0);
    if (!b) return;
    if (CBZ.spine) CBZ.spine.ask(ch, 1);
    add(ch, b.rotation, "x", w * (0.05 + 0.17 * m));
    add(ch, b.rotation, "z", 0.10 * w * m * s);
    add(ch, b.rotation, "y", 0.16 * w * m * s);
    if (ch.neck) { add(ch, ch.neck.rotation, "x", -0.12 * w * m); add(ch, ch.neck.rotation, "z", -0.07 * w * m * s); add(ch, ch.neck.rotation, "y", -0.14 * w * m * s); }
  }
  function heldUp(ch, dt) {
    const S = st(ch), b = ch.body, GH = CBZ.gunHold, cam = CBZ.camera, g = ch.group;
    const want = ch.wade > 0.3 && !(ch._aimHold > 0) && !ch.aimingPose && !(ch.fall && ch.fall.on) && !(ch._proneB > 0.05) ? 1 : 0;
    const k = ch._wdK = damp(ch._wdK || 0, want, want ? 5 : 8, dt);
    if (k < 0.02) { ch._wdK = 0; return; }
    const prop = gunOf(ch);
    if (!prop || !GH || !GH.free || !b || !prop.parent || !ch.sockets) return;
    if (cam && g) { const dx = g.position.x - cam.position.x, dz = g.position.z - cam.position.z; if (dx * dx + dz * dz > 55 * 55) return; }
    const pf = ch.profile, sc = pf && pf.torsoH ? (pf.legUp + pf.legLo + pf.torsoH) / 1.90 : 1, over = !!(S && S.over), sw = Math.sin(ch.phase || 0) * ch.wade;
    b.updateWorldMatrix(true, false); b.getWorldQuaternion(_rw);
    prop.updateWorldMatrix(true, false); prop.getWorldQuaternion(_rq);
    ch.sockets.rightHand.updateWorldMatrix(true, false); ch.sockets.rightHand.getWorldPosition(_rg);
    if (over) { _rh.set(-0.30 * sc, (2.60 + 0.03 * sw) * sc, 0.26 * sc); _rz.set(-0.86, -0.06 - 0.10 * sw, -0.42).normalize(); _ry.set(0, 1, 0.10); }
    else { _rh.set(-0.26 * sc, (1.80 + 0.03 * sw) * sc, 0.42 * sc); _rz.set(-0.80, -0.42 - 0.08 * sw, -0.26).normalize(); _ry.set(0.35, 1, -0.10); }
    b.localToWorld(_rh);
    _rx.crossVectors(_ry, _rz).normalize(); _ry.crossVectors(_rz, _rx);
    _rm.makeBasis(_rx, _ry, _rz);
    _rw.multiply(_q.setFromRotationMatrix(_rm));
    const e = sstep(0, 1, k);
    _rg.lerp(_rh, e); _rq.slerp(_rw, e);
    GH.free(ch, prop, _rg, _rq);
  }

  /* ---- BEHIND THE GUN ------------------------------------------------------
     A man in a gunfight does not stand to attention with a rifle. Left foot
     ahead, right foot back and out (the gait plants them: ch._gSt), knees soft,
     his weight forward into the gun, his cheek down on it; rounds coming in, he
     shrinks: lower, the shoulders up round the neck. */
  function braced(ch, S, dt, moving, speed, aimed) {
    const b = ch.body;
    if (!b) return;
    const cover = S.cover, over = cover && cover.low !== false && cover.peek > 0.5;
    const on = (S.ready || cover) && !ch.crouch && !(ch._cb > 0.4) && S.stance !== "prone" && !ch.surrender && !ch.handsUp && !ch.cuffed && !(ch._mK > 0.05) ? 1 : 0;
    const k = ch._sR = damp(ch._sR || 0, on, on ? 7 : 5, dt);
    if (k < 0.01) { ch._sR = ch._sOver = 0; if (ch.fightLow < 0) ch.fightLow = 0; return; }
    const d = ch._sDuck || 0, m = moving ? Math.min(1, speed / 1.2) : 0, s = 1 - m;
    // up over a wall no further than the gun must be: his shoulders a hand over the top of it
    const sc = scaleOf(ch), sh = 1.975;
    const wantOver = over ? clamp(sh - ((cover.h || 0.95) + 0.27) / sc, 0.05, 0.46) : 0;
    ch._sOver = damp(ch._sOver || 0, wantOver, 8, dt);
    ch.breath = ch.breath || 0;
    const w = Math.sin(ch.breath * 1.9);
    const drop = lowBy(ch, m) + k * 0.006 * w;
    if (ch.model) add(ch, ch.model.position, "y", -drop * sc);
    ch._sLow = drop * sc;
    if (!ch.fightStance) ch.fightLow = moving ? 0 : over ? -0.2 : -0.75;
    if (s > 0.5) { ch._gSt = 1; ch._gHeel0 = 0.10 * k; }
    if (CBZ.spine) CBZ.spine.ask(ch, k);
    ch.hipYaw = s > 0.5 ? -0.30 * k : null;
    add(ch, b.rotation, "x", k * (0.085 * s + 0.07 * m + 0.10 * ch._sOver / 0.3 * s + 0.36 * d + 0.008 * w));
    if (ch.neck) {
      add(ch, ch.neck.rotation, "x", k * ((aimed ? 0.10 : 0.02) + 0.05 * d - 0.05 * m));
      if (aimed) add(ch, ch.neck.rotation, "z", 0.09 * k);
    }
    // the shoulders come up round the ears
    const P = ch.parts;
    if (d > 0.01 && P.la && P.ra) { add(ch, P.la.position, "y", 0.045 * d * k); add(ch, P.ra.position, "y", 0.045 * d * k); }
  }
  /* ROUND A CORNER: his feet stay behind it and the trunk goes out past the edge,
     from the hips and along the back, the head brought level again; only an eye,
     a shoulder and the gun are out there. */
  function corner(ch, cover, dt) {
    const b = ch.body, p = (ch._sPeek || 0) * (ch._sR || 0);
    if (!b || cover.low !== false || p < 0.005) return;
    const side = cover.side < 0 ? -1 : 1;
    add(ch, b.rotation, "z", -side * 0.40 * p);
    add(ch, b.position, "x", side * 0.13 * p);
    if (ch.neck) add(ch, ch.neck.rotation, "z", side * 0.26 * p);
  }
  // the gun goes back into the shoulder, the shoulder goes with it, the head stays down on the stock
  function kick(ch, k) { if (ch) ch._sKick = Math.max(ch._sKick || 0, clamp01(k == null ? 0.5 : k)); }
  function kicked(ch, P) {
    const k = ch._sKick;
    add(ch, ch.body.rotation, "x", -0.055 * k); add(ch, ch.body.position, "z", -0.03 * k);
    if (P.ra) add(ch, P.ra.position, "z", -0.05 * k);
    if (ch.neck) add(ch, ch.neck.rotation, "x", -0.05 * k);
  }
  /* DOWN ON ONE KNEE (the rig's kneeling branch has the legs): over the front
     thigh behind the gun; making himself small he folds down on it, chin in,
     the gun held in against him. */
  // R: what a blow or a round is doing to him just now (meleeposes.js MP.still), on that knee for whatever reason
  function jolted(ch, R) {
    const b = ch.body;
    add(ch, b.rotation, "x", 0.8 * R.bx); add(ch, b.rotation, "y", R.by); add(ch, b.rotation, "z", R.bz);
    if (ch.neck) { add(ch, ch.neck.rotation, "x", 0.8 * R.nx); add(ch, ch.neck.rotation, "y", R.ny); add(ch, ch.neck.rotation, "z", R.nz); }
    const P = ch.parts;
    if (P.la && P.ra) { add(ch, P.la.position, "y", R.upL); add(ch, P.ra.position, "y", R.upR); }
  }
  function kneel(ch, dt, J, kb, R) {
    const S = st(ch), b = ch.body;
    if (!(ch._sKn > 0) || !b) { if (R && b) jolted(ch, R); return false; }
    const d = ch._sDuck || 0, e = sstep(0, 1, kb), aimed = ch._aimHold > 0 || ch.aimingPose, w = Math.sin((ch.breath || 0) * 1.9);
    if (CBZ.spine) CBZ.spine.ask(ch, 1);
    ch.hipYaw = -0.18 * e;
    b.rotation.x = 0; b.rotation.z = 0;
    add(ch, b.rotation, "x", e * (0.13 + 0.62 * d + 0.010 * w));
    if (ch.neck) { ch.neck.rotation.x = 0; ch.neck.rotation.z = 0; add(ch, ch.neck.rotation, "x", e * ((aimed ? 0.06 : -0.04) - 0.10 * d)); add(ch, ch.neck.rotation, "z", aimed ? 0.09 * e : 0); }
    const P = ch.parts;
    if (d > 0.01 && P.la && P.ra) { add(ch, P.la.position, "y", 0.05 * d); add(ch, P.ra.position, "y", 0.05 * d); }
    ch._sLow = -(ch.postureSink || 0);
    if (S && S.carry && !aimed) {
      const prop = gunOf(ch), mode = d > 0.5 ? "duck" : S.carry === "patrol" ? "low" : S.carry;
      let held = false;
      if (prop && CBZ.gunHold && CBZ.gunHold.carry) { try { held = CBZ.gunHold.carry(ch, prop, mode); } catch (x) { held = false; } }
      if (!held) { const C = CARRY[mode] || CARRY.low; setArm(P.ra, J.ra, C.ra, 1, dt, 14); setArm(P.la, J.la, C.la, 1, dt, 14); }
    }
    if (ch._sKick) kicked(ch, P);
    if (R) jolted(ch, R);
    const A = act(ch);
    if (A) {
      const u = clamp01(A.t / A.dur);
      if (A.kind === "reload") { if (!(S && S.late)) reloadPose(ch, A, u, dt, J); }
      else if (A.kind === "throw") throwPose(ch, A, u, dt, J);
      else if (A.kind === "flinch") hitPose(ch, A, u, dt, J);
    }
    return true;
  }
  // he is not standing upright over his feet (what aims at him looks for his head where it is drawn)
  function folded(ch) { return !!ch && (ch._sKn > 0.1 || ch._sLow > 0.14 || ch._sPeek > 0.15 || ch._proneB > 0.3 || ch._cb > 0.3); }
  // after the pass that has his arms in this game: his chest was turned for the gun, so it is set on his hips again
  function late(ch, dt) {
    const A = act(ch);
    if ((ch._sR > 0.01 || ch._sKn > 0) && CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
    if (A && A.kind === "reload" && ch.soldier && ch.soldier.late) reloadPose(ch, A, clamp01(A.t / A.dur), dt, ch.low || {});
    else if (ch.wade > 0 || ch._wdK > 0) heldUp(ch, dt);
  }

  /* ---- THE RELOAD -----------------------------------------------------------
     CBZ.gunReload's table (systems/gunhands.js), the one the player's hands
     follow: the firing hand brings the gun in against the chest, muzzle off to
     the side and the well turned to the other hand; the empty magazine drops
     out, a fresh one comes up off the belt in his fist and goes home, the
     handle is run, and the gun goes back where it was. His eyes are on it. */
  const RELOAD_NEAR2 = 45 * 45;
  const _rg = THREE ? new THREE.Vector3() : null, _rq = THREE ? new THREE.Quaternion() : null, _rw = THREE ? new THREE.Quaternion() : null, _rm = THREE ? new THREE.Matrix4() : null;
  const _rx = THREE ? new THREE.Vector3() : null, _ry = THREE ? new THREE.Vector3() : null, _rz = THREE ? new THREE.Vector3() : null, _rh = THREE ? new THREE.Vector3() : null, _rb = THREE ? new THREE.Vector3() : null;
  const RL_O = { hand: null, drop: "fall" };
  function reloadPoint(ch, RL, prop, key, sc, home, out) {
    if (key === "support" || key === "grip") return out.copy(home);
    if (key === "pouch") return ch.body.localToWorld(out.set(0.30 * sc, 1.02 * sc, 0.13 * sc));
    return RL.point(prop, key, out) ? prop.localToWorld(out) : out.copy(home);
  }
  function reloadPose(ch, A, u, dt, J) {
    const P = ch.parts, GH = CBZ.gunHold, RL = CBZ.gunReload;
    if (!P || !P.la || !P.ra || !ch.body) return;
    const env = sstep(0, 0.11, u) * (1 - sstep(0.90, 1.0, u));
    if (ch.neck) { add(ch, ch.neck.rotation, "x", 0.26 * env); add(ch, ch.neck.rotation, "z", -0.06 * env); }
    if (A.n > 1) u = u >= 1 ? 1 : (u * A.n) % 1;
    const prop = gunOf(ch), rec = prop && RL && RL.recipe(prop), cam = CBZ.camera, g = ch.group;
    let near = !!(rec && rec.l && rec.at && GH && GH.free && CBZ.charArmTo && ch.sockets && ch.sockets.leftHand && prop.parent);
    if (near && cam && g) { const dx = g.position.x - cam.position.x, dz = g.position.z - cam.position.z; near = dx * dx + dz * dz < RELOAD_NEAR2; }
    if (!near) {
      // too far off to see a hand on a magazine: the arm goes down to the belt and comes back
      const dip = bump(0.24, 0.66, u);
      add(ch, P.la.rotation, "x", (0.70 * dip - 0.30 * bump(0.74, 0.92, u)) * env);
      add(ch, J.la && J.la.rotation, "x", (-0.35 * dip - 0.80 * bump(0.74, 0.92, u)) * env);
      return;
    }
    const pf = ch.profile, sc = pf && pf.torsoH ? (pf.legUp + pf.legLo + pf.torsoH) / 1.90 : 1, b = ch.body;
    ch._sRl = prop;
    b.updateWorldMatrix(true, false); b.getWorldQuaternion(_rw);
    prop.updateWorldMatrix(true, false); prop.getWorldQuaternion(_rq);
    ch.sockets.rightHand.updateWorldMatrix(true, false); ch.sockets.rightHand.getWorldPosition(_rg);
    // the gun as it is worked on: held in, pointing off to the side, rolled so the well faces the other hand
    const c = rec.charge && rec.atCharge ? bump(rec.charge[0] - 0.05, rec.charge[1] + 0.05, u) : 0, A0 = rec.at, A1 = rec.atCharge || A0, W = rec.work;
    _rh.set((A0[0] + (A1[0] - A0[0]) * c - 0.04) * sc, (A0[1] + (A1[1] - A0[1]) * c + 0.10) * sc, (A0[2] + (A1[2] - A0[2]) * c - 0.10) * sc);
    b.localToWorld(_rh);
    _rz.set(-W[0], -W[1] - 0.32, -W[2]).normalize();
    _ry.set(-0.42, 1, 0); _rx.crossVectors(_ry, _rz).normalize(); _ry.crossVectors(_rz, _rx);
    _rm.makeBasis(_rx, _ry, _rz);
    _rw.multiply(_q.setFromRotationMatrix(_rm));
    _rg.lerp(_rh, env); _rq.slerp(_rw, env);
    GH.free(ch, prop, _rg, _rq);
    prop.updateWorldMatrix(true, false);
    ch.sockets.leftHand.updateWorldMatrix(true, false); ch.sockets.leftHand.getWorldPosition(_rh);
    RL_O.hand = null; RL.pose(prop, u, RL_O);
    const s = RL.seg(rec.l, u), at = s.u, arc = s.arc, dwell = s.dwell, kb = s.b;
    reloadPoint(ch, RL, prop, s.a, sc, _rh, _p); reloadPoint(ch, RL, prop, kb, sc, _rh, _rb);
    _p.lerp(_rb, at);
    if (arc > 0) { b.getWorldQuaternion(_rw); _p.add(_rb.set(arc, -0.35 * arc, 0).applyQuaternion(_rw)); }
    if (CBZ.charArmTo.rest) CBZ.charArmTo.rest(ch, "l", 0);
    CBZ.charArmTo(ch, _p, "l", 1);
    const has = u >= rec.grab && u < rec.seat;
    if (ch.setHandPose) ch.setHandPose("l", dwell || has ? "grip" : "relaxed");
    if (has) {
      ch.sockets.leftHand.updateWorldMatrix(true, false);
      RL_O.hand = prop.worldToLocal(ch.sockets.leftHand.getWorldPosition(_rh));
      RL.pose(prop, u, RL_O);
    }
  }

  /* ---- THE THROW ------------------------------------------------------------
     0 .. 0.38  wind-up: the right shoulder goes back and the hand cocks
                behind the head, elbow up and out; the left arm points at the
                target; the weight rocks onto the back foot
     0.38..0.52 the release: hips then shoulders turn through, the elbow leads,
                the forearm whips over and extends, the weight goes forward
     0.52..1    follow-through: the arm carries on down and across the body,
                the chest over the front knee, then everything settles */
  function throwPose(ch, A, u, dt, J) {
    const P = ch.parts;
    if (!P || !P.ra || !ch.body) return;
    const wind = sstep(0.0, 0.38, u) * (1 - sstep(0.38, 0.52, u));
    const rel = bump(0.36, 0.62, u);
    const fol = sstep(0.46, 0.62, u) * (1 - sstep(0.80, 1.0, u));
    const all = sstep(0, 0.12, u) * (1 - sstep(0.86, 1.0, u));
    // torso: turn back, then through; lean back, then over
    ch.body.rotation.y = -0.62 * wind + 0.10 * rel + 0.48 * fol;
    add(ch, ch.body.rotation, "x", -0.16 * wind + 0.10 * rel + 0.30 * fol);
    add(ch, ch.body.rotation, "z", 0.10 * wind - 0.06 * fol);
    // the throwing arm (ra): cocked high behind -> over the top -> down across
    const rx = 0.55 * wind - 2.55 * rel - 0.65 * fol;
    const rz = -1.05 * wind - 0.20 * rel + 0.50 * fol;
    const re = -1.75 * wind - 0.45 * rel - 0.35 * fol;
    P.ra.rotation.x = lerp(P.ra.rotation.x, rx, all);
    P.ra.rotation.y = lerp(P.ra.rotation.y, -0.30 * wind, all);
    P.ra.rotation.z = lerp(P.ra.rotation.z, rz, all);
    P.ra.position.z = lerp(P.ra.position.z, -0.04 * wind + 0.10 * fol, all);
    if (J.ra) J.ra.rotation.x = lerp(J.ra.rotation.x, re, all);
    // the guide arm points at where it is going, then tucks as the body turns
    if (P.la) {
      P.la.rotation.x = lerp(P.la.rotation.x, -1.40 * wind - 0.40 * fol, all);
      P.la.rotation.z = lerp(P.la.rotation.z, 0.12 * wind - 0.20 * fol, all);
      P.la.rotation.y = lerp(P.la.rotation.y, 0, all);
      if (J.la) J.la.rotation.x = lerp(J.la.rotation.x, -0.25 * wind - 1.25 * fol, all);
    }
    if (ch.neck) ch.neck.rotation.y = lerp(ch.neck.rotation.y, 0.55 * wind - 0.40 * fol, all);
    if (ch.setHandPose) ch.setHandPose("r", u < 0.47 ? "grip" : "relaxed");
    ch._sNeckY = 1;
  }

  /* ---- A ROUND LANDS ---------------------------------------------------------
     flinch    the torso jolts with the round and the shoulders come up — he
               keeps going (0.4 s)
     stumble   the upper body is thrown over the hips (forward if the round
               came from behind or he was running into it, back otherwise),
               the arms go out for balance, he dips, catches it (0.8 s)
     fall      he goes down: the rig's keyed fall and get-up (meleeposes) */
  function hitPose(ch, A, u, dt, J) {
    const P = ch.parts;
    if (!ch.body) return;
    const big = A.kind === "stumble";
    const e = big ? Math.sin(PI * Math.pow(u, 0.6)) : Math.sin(PI * Math.pow(u, 0.45));
    const amp = (big ? 0.55 : 0.22) * (0.5 + 0.5 * A.sev);
    // the round's direction in the body frame: dz < 0 = from the front
    add(ch, ch.body.rotation, "x", amp * e * (A.dz >= 0 ? 1 : -0.7));
    add(ch, ch.body.rotation, "z", amp * 0.6 * e * clamp(-A.dx, -1, 1));
    add(ch, ch.body.position, "y", -(big ? 0.10 : 0.03) * e);
    if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x, -0.25 * e * (A.dz >= 0 ? 1 : -1), 14, dt);
    if (big && P) {
      // arms out for balance
      if (P.la) { P.la.rotation.z = lerp(P.la.rotation.z, 0.95, e); P.la.rotation.x = lerp(P.la.rotation.x, -0.70, e); }
      if (P.ra) { P.ra.rotation.z = lerp(P.ra.rotation.z, -0.95, e); P.ra.rotation.x = lerp(P.ra.rotation.x, -0.55, e); }
      if (J.la) J.la.rotation.x = lerp(J.la.rotation.x, -0.45, e);
      if (J.ra) J.ra.rotation.x = lerp(J.ra.rotation.x, -0.45, e);
    } else if (P) {
      // the shoulders hunch round the hit (rolled forward, not across)
      add(ch, P.la && P.la.position, "z", 0.05 * e);
      add(ch, P.ra && P.ra.position, "z", 0.05 * e);
    }
  }

  /* ---- THE DIVE (end of a bound) ------------------------------------------
     0 .. 0.24  the last stride drops into a lunge: chest forward and down,
                both hands out to take the ground
     0.24 .. 1  down: the prone pose takes the body (fast), the hands land
                first and fold into the firing position */
  function divePose(ch, A, u, dt, J) {
    const P = ch.parts;
    if (!ch.body || u >= 0.24) return;
    const k = sstep(0, 0.24, u);
    add(ch, ch.body.rotation, "x", 0.75 * k);
    add(ch, ch.body.position, "y", -0.14 * k);
    if (P.la) { P.la.rotation.x = lerp(P.la.rotation.x, -1.55, k); P.la.rotation.z = lerp(P.la.rotation.z, 0.20, k); }
    if (P.ra) { P.ra.rotation.x = lerp(P.ra.rotation.x, -1.55, k); P.ra.rotation.z = lerp(P.ra.rotation.z, -0.20, k); }
    if (J.la) J.la.rotation.x = lerp(J.la.rotation.x, -0.30, k);
    if (J.ra) J.ra.rotation.x = lerp(J.ra.rotation.x, -0.30, k);
    if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x, -0.35 * k, 12, dt);
  }

  /* ---- PRONE: THE CRAWL ------------------------------------------------------
     A leopard crawl: one knee draws up beside the body (the hip flexes and
     opens), the opposite elbow reaches forward, the body rolls a little onto
     the side the knee came up; then the other pair. Called from the prone
     branch with that branch's own rates; returns nothing (writes deltas onto
     targets the branch has just damped). `crawl` 0..1 = how much he is
     actually moving. */
  const CRAWL_STRIDE = 0.5;
  function crawl(ch, dt, speed, J) {
    if (ch.model && ch !== CBZ.playerChar) offBelly(ch, ch.parts, J, dt);          // (the same way down)
    const P = ch.parts;
    if (!P || !P.ll || !P.rl) return;
    // (he is crawling when he is actually covering ground: a man holding still
    // whose speed jittered over 0.12 used to pump one knee up beside him)
    const going = speed > (ch._sCrawlK > 0.5 ? 0.18 : 0.32);
    const k = ch._sCrawlK = damp(ch._sCrawlK || 0, going ? 1 : 0, 6, dt);
    if (k < 0.01) return;
    // one crawl cycle (both sides) covers CRAWL_STRIDE of ground; it runs on
    // ch.phase like the walk, so a baked crowd clip can measure its period
    if (going) ch.phase = (ch.phase || 0) + (Math.PI * 2) * Math.min(speed, 1.2) / CRAWL_STRIDE * dt;
    const s = Math.sin(ch.phase || 0), dL = Math.max(0, s), dR = Math.max(0, -s);
    // legs: ll is physical right (-X), rl physical left (+X)
    // (the knee comes up beside the hip, not up to the ribs)
    add(ch, P.ll.rotation, "x", -0.62 * dR * k); add(ch, P.ll.rotation, "z", -0.42 * dR * k);
    add(ch, P.rl.rotation, "x", -0.62 * dL * k); add(ch, P.rl.rotation, "z", 0.42 * dL * k);
    add(ch, J.ll && J.ll.rotation, "x", 0.95 * dR * k);
    add(ch, J.rl && J.rl.rotation, "x", 0.95 * dL * k);
    // arms: the opposite elbow reaches (la is physical left)
    add(ch, P.la && P.la.rotation, "x", -0.40 * dR * k);
    add(ch, P.ra && P.ra.rotation, "x", -0.40 * dL * k);
    // the body rolls onto the side the knee comes up, and wriggles
    if (ch.body) { add(ch, ch.body.rotation, "z", 0.10 * s * k); add(ch, ch.body.rotation, "y", 0.06 * s * k); }
  }

  /* ---- VERBS --------------------------------------------------------------- */
  // o.n: a gun fed one at a time (a shotgun) goes through it n times
  function reload(ch, o) { return ch ? start(ch, "reload", (o && o.dur) || 2.3, { n: (o && o.n) || 1 }) : null; }
  function throwGrenade(ch, o) {
    if (!ch) return null;
    o = o || {};
    return start(ch, "throw", o.dur || 1.25, { onRelease: o.onRelease || null });
  }
  /* o: { sev 0..1, dirX/dirZ: the WORLD direction the round travelled,
          zone: "head"|"torso"|"gut"|"armL"|"armR"|"legL"|"legR"|"legs",
          running: bool (else read off the rig's own measured speed) } */
  function hit(ch, o) {
    if (!ch) return null;
    o = o || {};
    const sev = clamp01(o.sev == null ? 0.5 : o.sev);
    let dx = 0, dz = 1;
    if (o.dirX != null && ch.group) {
      const yaw = ch.group.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw);
      dx = o.dirX * c - (o.dirZ || 0) * s; dz = o.dirX * s + (o.dirZ || 0) * c;
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    }
    const G = ch._gv;
    const running = o.running != null ? !!o.running : !!(G && G.v > 2.4);
    if (o.zone) wound(ch, o.zone, sev);
    // a hard round on a running man, or a leg taken out from under him: down
    const legShot = o.zone === "legL" || o.zone === "legR" || o.zone === "legs";
    if ((sev > 0.78 || (legShot && running && sev > 0.5)) && CBZ.meleePoses && CBZ.meleePoses.startFall) {
      CBZ.meleePoses.startFall(ch, { variant: dz > 0 || running ? "face" : "back", side: dx < 0 ? -1 : 1, ko: false, dur: 0.9 + 0.8 * sev });
      if (ch._sAct) ch._sAct.on = false;
      return "fall";
    }
    const kind = sev > 0.40 || (running && sev > 0.25) ? "stumble" : "flinch";
    start(ch, kind, kind === "stumble" ? 0.75 : 0.38, { sev, dx, dz: running ? Math.max(dz, 0.3) : dz });
    return kind;
  }
  function wound(ch, zone, sev) {
    if (!ch) return;
    sev = clamp01(sev == null ? 0.5 : sev);
    const t = 40 + 80 * sev;
    if (zone === "legL" || zone === "legR") {
      // character.js's limp: side < 0 is ll (the physical right leg)
      const side = zone === "legR" ? -1 : 1;
      const lh = ch.legHurt;
      if (!lh || lh.sev < sev) ch.legHurt = { side, sev, t };
    } else if (zone === "legs") {
      ch._sLegsGone = sev > 0.5;
      ch.legHurt = { side: -1, sev, t };
    } else if (zone === "armL" || zone === "armR") {
      ch._sArmHurt = { side: zone === "armR" ? -1 : 1, sev, t };
    } else if (zone === "torso" || zone === "gut") {
      if (!ch._sTorsoHurt || ch._sTorsoHurt.sev < sev) ch._sTorsoHurt = { sev, t };
    }
  }
  function dive(ch, o) { if (!ch) return null; return start(ch, "dive", (o && o.dur) || 0.95); }
  /* o: { ledgeX, ledgeZ (the near edge, world), top (its height), dirX, dirZ
         (the way over), span (its depth), dur (s), style "speed"|"kong" }
     The pose and the hands are the shared traversal's (character.js); the
     ROOT's arc over the wall is the caller's — vaultArc(u, h) is the standard
     one (u = the vault's progress, h = the wall's height over his feet). */
  function vault(ch, o) {
    if (!ch) return null;
    o = o || {};
    const dur = o.dur || 0.6;
    ch.traversePose = { kind: "vault", style: o.style || "speed", t: 0, _soldier: true,
      ledgeX: o.ledgeX, ledgeZ: o.ledgeZ, top: o.top, dirX: o.dirX != null ? o.dirX : 0, dirZ: o.dirZ != null ? o.dirZ : 1, span: o.span || 0.3 };
    return start(ch, "vault", dur);
  }
  function vaultArc(u, h) { return (h + 0.12) * Math.sin(PI * clamp01(u)) * (u < 0.5 ? 1 : 1 - 0.35 * sstep(0.5, 1, u)); }
  function busy(ch) { const A = act(ch); return A ? A.kind : null; }

  CBZ.soldier = { pre, pose, kneel, late, crawl, kick, rooted, sunk, folded, reload, throwGrenade, hit, wound, dive, vault, vaultArc, busy, gunOf, CARRY };
})();
