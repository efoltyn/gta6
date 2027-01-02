/* ============================================================
   systems/actorweapons.js - visible actor-carried guns + muzzle sockets.

   City combat, police response, gangs, and prison/city stand-offs should not
   invent their own "shot origin" coordinates. This helper attaches the same
   weapon appearance models to actor hands and exposes a world-space barrel tip.

   It also OWNS gun-away intent: a beat cop's pistol on the belt at 0★ is what
   makes the DRAW an escalation cue, and a stowed gun behind cover is what keeps
   muzzles from poking through walls. actor.armed=false (how police.js ships
   holstering today) and the canonical actor._holstered both read "in the
   leather"; actor._gunLowered / actor._gunHidden (police gun-stops, combat.js
   walled-off stows) read "drawn but away". The per-frame pose pass respects
   ALL of them — its self-heal must never force a deliberately-stowed gun back
   into the hand. Stowing is a visibility flip ONLY: the prop never leaves its
   socket and a re-draw never rebuilds geometry (we're draw-call/alloc bound).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  const tmp = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const quat = new THREE.Quaternion();

  CBZ.CONFIG = CBZ.CONFIG || {};
  if (CBZ.CONFIG.WEAPON_GROUND_PHYSICS == null) CBZ.CONFIG.WEAPON_GROUND_PHYSICS = true;

  /* ==== CBZ.holds — WHAT IS IN THE HAND, AND HOW MANY HANDS IT TAKES =======
     Owner (2026-09-28): "two-handed small guns look stupid and don't work" at
     this body's proportions (short arms, a big head: both forearms folded into
     the chest, the fists merged, the gun vanished between them), and "make
     this a smarter engine of the way hands hold things".

     ONE ANSWER for every held thing, by CLASS, not by weapon id or by stance
     special case scattered through the solvers:
       handgun  pistols, revolvers, the Desert Eagle, machine pistols (Uzi),
                the taser: ONE hand in third person (carry, walk, hip,
                aimed with the arm out, the off hand free for a torch, a door,
                a radio, cuffs). Except a PISTOL in the hands of somebody who
                was taught to shoot (drilledHold: police, guards, soldiers,
                agents): both hands on it, out at the eye when it is aimed,
                down in front of the belt when it is not. A street gunman
                sticks it out in one hand. First person: two hands only when aimed
                (down the sights, like every shooter), one at the hip.
       long     anything with a stock in the shoulder or a tube on it (rifles,
                the shotgun, the sniper, the LMG, the stocked MP5, launchers):
                two hands always. With the off hand taken by something else
                (a door, a ladder rung) it is a one-hand carry for that beat.
       melee    a blade or a bat in one fist.
       small    a torch, a keycard, a phone, a detonator, a bandage roll, a
                paper, a grenade, a C4 brick: one hand.
       bulky    a crate, a body: two hands.
     The weapon row names its class (weapon-data.js `holdClass`); a row without
     one is classed off its slot. Items name theirs in ITEM_CLASS.

     ANCHORS. Every held thing's grip points come from the MODEL, never from a
     per-gun table here: CBZ.holds.anchors(prop) reads the appearance's own
     anchor record (userData.anchors, the contract at the top of
     weapons/appearances/sidearm.js: { pos, quat } per grip, trigger,
     support, muzzle, mag (+ well), stock, bolt, charge, sight, lens; also a
     Vector3 / Object3D, or a child named "anchor_<name>"), and only falls
     back to older data (the kit's K.hand grip spec, userData.grips) for a
     point a model does not name. Positions come back here; the frames
     (quat) are CBZ.gunAnchors.world's. The solvers (CBZ.gunHold below,
     fpsmode's grasped hands, gunhands' reload paths) take their points from
     here. */
  const HOLD_CLASS = {
    handgun: { tp: 1, fpAimed: 2, fpHip: 1 },
    long: { tp: 2, fpAimed: 2, fpHip: 2 },
    melee: { tp: 1, fpAimed: 1, fpHip: 1 },
    small: { tp: 1, fpAimed: 1, fpHip: 1 },
    bulky: { tp: 2, fpAimed: 2, fpHip: 2 },
  };
  const ITEM_CLASS = {
    flashlight: "small", torch: "small", keycard: "small", card: "small", phone: "small", radio: "small",
    detonator: "small", bandage: "small", roll: "small", paper: "small", note: "small", grenade: "small",
    frag: "small", c4: "small", charge: "small", key: "small", cigarette: "small",
    crate: "bulky", box: "bulky", body: "bulky",
  };
  function holdRow(x) {
    if (!x) return null;
    if (typeof x === "string") return (CBZ.weaponById && CBZ.weaponById(x)) || { id: x, item: ITEM_CLASS[x] ? x : null };
    if (x.isObject3D) {
      const ud = x.userData || {};
      if (ud.holdClass) return { holdClass: ud.holdClass };
      if (ud.weaponId) return (CBZ.weaponById && CBZ.weaponById(ud.weaponId)) || { id: ud.weaponId, slot: ud.weaponSlot, melee: ud.weaponMelee };
      if (ud.heldKind) return { id: ud.heldKind, item: ud.heldKind };
      return null;
    }
    return x;                                       // a weapon row / item record
  }
  function holdClassOf(x) {
    const r = holdRow(x);
    if (!r) return "small";
    if (r.holdClass && HOLD_CLASS[r.holdClass]) return r.holdClass;
    if (r.item || ITEM_CLASS[r.id]) return ITEM_CLASS[r.item || r.id] || "small";
    if (r.melee) return "melee";
    const slot = r.slot || "pistol";
    return slot === "pistol" || slot === "utility" ? "handgun" : "long";
  }
  /* hands(x, o): 1 or 2.
       o.view    "tp" (default: a body in the world) or "fp" (the viewmodel)
       o.aimed   presenting / down the sights
       o.offBusy the off hand is doing something else (a door, a torch, a rung) */
  function holdHands(x, o) {
    o = o || {};
    const C = HOLD_CLASS[holdClassOf(x)] || HOLD_CLASS.small;
    let n = o.view === "fp" ? (o.aimed ? C.fpAimed : C.fpHip) : C.tp;
    if (o.view !== "fp" && x && x.isObject3D && x.userData.drilled) n = 2;      // (a pistol in the hands of somebody who was taught: drilledHold)
    if (n === 2 && o.offBusy) n = 1;
    return n;
  }
  const _anV = new THREE.Vector3();
  function anchorLocal(prop, v, out) {
    if (!v) return null;
    if (v.isVector3) return out.copy(v);
    if (v.isObject3D) {
      // an Object3D anchor anywhere under the prop: its origin in prop space
      out.set(0, 0, 0);
      for (let o = v; o && o !== prop; o = o.parent) { o.updateMatrix(); out.applyMatrix4(o.matrix); }
      return out;
    }
    if (Array.isArray(v) && v.length >= 3) return out.set(v[0], v[1], v[2]);
    if (v.pos && v.pos.isVector3) return out.copy(v.pos);         // the appearance contract's { pos, quat }
    return null;
  }
  /* anchors(prop) -> { name: Vector3 in prop (model) space }, cached on the
     prop (a model never changes shape; a moving part like a pump is read
     live by its own driver, not from here). */
  function holdAnchors(prop) {
    const ud = prop && prop.userData;
    if (!ud) return {};
    if (ud._anchors) return ud._anchors;
    const A = {};
    // 1. the appearance's own named anchors
    const auth = ud.anchors;
    if (auth) for (const k in auth) {
      const v = auth[k];
      if (!v || typeof v !== "object") continue;                  // k (units per metre)
      const p = anchorLocal(prop, v, new THREE.Vector3());
      if (p) A[k] = p;
      if (v.well && v.well.isVector3 && !A.well) A.well = v.well.clone();       // the mag's mouth
      else if (v.well && v.well.pos && !A.well) A.well = v.well.pos.clone();
    }
    prop.traverse(function (o) {
      const m = o.name && /^anchor[_:]?(\w+)$/.exec(o.name);
      if (m && !A[m[1]]) A[m[1]] = anchorLocal(prop, o, new THREE.Vector3());
    });
    // 2. what the older models publish
    let owner = null;
    prop.traverse(function (o) { if (!owner && o.userData && o.userData.fireGrip) owner = o; });
    if (owner && (!A.grip || !A.trigger)) {
      const h = owner.userData.fireGrip, M = new THREE.Matrix4();
      for (let o = owner; o && o !== prop; o = o.parent) { o.updateMatrix(); M.premultiply(o.matrix); }
      if (!A.grip) A.grip = new THREE.Vector3(0, h.at[0], h.at[1]).applyMatrix4(M);
      if (!A.trigger && h.trigger) A.trigger = new THREE.Vector3(0, h.trigger[0], h.trigger[1]).applyMatrix4(M);
    }
    const g = ud.grips;
    if (g) {
      if (!A.support && g.support && g.support.isVector3) A.support = g.support.clone();
      if (!A.mag && g.mag && g.mag.isVector3) A.mag = g.mag.clone();
      if (!A.charge && g.charge && g.charge.isVector3) A.charge = g.charge.clone();
    }
    if (!A.muzzle && ud.muzzle && ud.muzzle.isVector3) A.muzzle = ud.muzzle.clone();
    if (!A.pump && ud.pump && ud.pump.isObject3D) A.pump = anchorLocal(prop, ud.pump, new THREE.Vector3());
    ud._anchors = A;
    return A;
  }
  const IN_WORLD = { view: "tp" };                             // (asked of every armed man in every frame)
  CBZ.holds = {
    CLASS: HOLD_CLASS, ITEM_CLASS: ITEM_CLASS,
    classOf: holdClassOf, hands: holdHands, anchors: holdAnchors,
    // world position of a named anchor (null if the model has none)
    anchorWorld: function (prop, name, out) {
      const a = holdAnchors(prop)[name];
      if (!a) return null;
      prop.updateWorldMatrix(true, false);
      return prop.localToWorld((out || _anV).copy(a));
    },
  };

  /* ==== CBZ.gunHold: THE BODY'S HANDS CLOSED ON THE GUN'S OWN GRIPS =========
     Every kit gun carries its grip record (K.hand: userData.fireGrip) and the
     part its off hand holds (userData.grips.hold). systems/fphands.js closes a
     hand on the drawn gun there, once per gun and hand size, for the lens and
     for every body alike; here the ARMS bring those hands to the gun. A hand is
     fixed on its grip (z.fQ, z.sQ: its frame in the gun's space), the elbow goes
     round its circle to where that hand's wrist is easiest (character.js
     charArmTo.wrist, `held`), and a wrist gives its range and no more: past it
     an aimed gun keeps its line and a carried one turns with the fist.

     WHO MOVES: the firing hand is where the ARM is and the GUN follows it: the
     gun's orientation is the aim (player presenting) or the forearm (low ready),
     its position is "grip in the fist". The support hand moves to the gun. An
     NPC's whole two-hand ready pose is solved ONCE per (body, gun) in its body
     frame and copied every frame after (ready() below). It lives HERE, beside
     buildActorWeapon, because every page that puts a gun in a body's hands loads
     this file; systems/gunhands.js (player support hand + reload) and
     holsterprops.js (player firing hand) call it. */
  const gunJobs = new WeakMap();
  const GH = (function () {
    const WEB = 0.040;                // m (hand): the middle of the fist below the top of a grip
    const PAST = 0.04;                // rad a hold may ask of a wrist beyond its range before another is looked for
    const LANDED = 0.006;             // world metres between a support hand and its place on the gun that are none
    const V = (x, y, z) => new THREE.Vector3(x, y, z);

    /* ---- the grips of one weapon, in its own model space ----------------
       Cached on the prop: the prop's model never changes shape. sup: the part
       the off hand holds, null for a gun that is one-handed in a body's hands
       (CBZ.holds decides). */
    function specOf(prop) {
      const ud = prop && prop.userData;
      if (!ud) return null;
      if (ud._holdSpec !== undefined) return ud._holdSpec;
      let owner = null, sc = 1;
      prop.traverse(function (o) { if (!owner && o.userData && o.userData.fireGrip) owner = o; });
      // owner -> prop matrix (the taser builds its grip inside a scaled group)
      const M = new THREE.Matrix4();
      for (let o = owner; o && o !== prop; o = o.parent) { o.updateMatrix(); M.premultiply(o.matrix); sc *= o.scale.x || 1; }
      const h = owner && owner.userData.fireGrip, R = (h && h.rake) || 0, hold = ud.grips && ud.grips.hold;
      const two = CBZ.holds.hands(prop, IN_WORLD) >= 2;
      const spec = h ? { sup: !two ? null : hold ? { kind: hold.kind } : ud.drilled ? { kind: "cup" } : null } : null;
      // (not enumerable: Object3D.copy JSON-clones userData, a prop must not drag itself into its own clone)
      if (spec) Object.defineProperty(spec, "_g", { value: { prop: prop, owner: owner, h: h, M: M, sc: sc, hold: spec.sup ? hold : null,
        top: V(0, h.at[0], h.at[1]).applyMatrix4(M), axis: V(0, Math.cos(R), -Math.sin(R)).transformDirection(M) }, enumerable: false, configurable: true });
      ud._holdSpec = spec;
      return spec;
    }
    // (made out here: made in the steps below it held all they work with, and every grip there is kept the first gun it was worked out
    // on, the hand that gun was in and the whole man)
    const inHand = (p, qi, k) => function (v, out) { return out.copy(v).sub(p).applyQuaternion(qi).multiplyScalar(k); };
    // Callers dressing several people can pay for each hand on a
    // separate frame. The pose solver then uses these same cached grasps.
    function* prepareGrips(ch, prop) {
      const spec = specOf(prop), hand = handOf(ch, 1);
      if (!spec || !hand?.userData.fit) return;
      const k = hand.userData.fit.s / (prop.scale.x || 1);
      yield* graspSteps(spec, k, "f");
      yield;
      if (spec.sup) { yield* graspSteps(spec, k, "s"); yield; }
    }
    /* Both hands on that gun for one hand size (k = model units per hand metre):
       fc, sc   the middle of each grip (prop space)
       fQ, sQ   each hand's frame on the gun; fH, sH the point of the hand that
                is on fc, sc (hand frame, hand metres)
       fPose, sPose   their fingers; fShot: the same with the index on the trigger
       Cached on the spec for the last hand size asked (a prop lives in one body's
       hand). */
    function sized(spec, k) {
      if (spec._k === k) return spec._z;
      const g = spec._g, s = g.hold, z = spec._z || { fc: V(0, 0, 0), sc: V(0, 0, 0), fH: V(0, 0, 0), sH: V(0, 0, 0) };
      z.fc.copy(g.top).addScaledVector(g.axis, -WEB * k);
      const F = graspOf(spec, k, "f"), S = spec.sup ? graspOf(spec, k, "s") : null;
      z.fQ = F.q; z.fPose = F.pose; z.fShot = F.shot; F.toH(z.fc, z.fH);
      if (s) {
        if (s.kind === "vgrip") z.sc.set(0, Math.cos(s.rake || 0), -Math.sin(s.rake || 0)).multiplyScalar(-(WEB + 0.010) * k).add(V(0, s.y, s.z));
        else z.sc.set(0, s.y, s.z + (s.slide == null ? 0.03 : s.slide));
        z.sQ = S.q; z.sPose = S.pose; S.toH(z.sc, z.sH);
      } else if (S) { z.sc.copy(S.at); z.sQ = S.q; z.sPose = S.pose; S.toH(z.sc, z.sH); }      // (the cup: round the firing hand)
      // (where the grip's middle is in each hand: fphands gripCentre, contactOf)
      const P = CBZ.fpHands.POSES, mid = function (pose, h, sx) { if (P[pose]) P[pose].centre = [h.x * sx, h.y, h.z]; };
      mid(z.fPose, z.fH, 1); if (z.fShot) mid(z.fShot, z.fH, 1); if (S) mid(z.sPose, z.sH, -1);
      spec._k = k; spec._z = z;
      return z;
    }
    /* One grasp per (gun, grip, hand size), shared by every body that holds that
       gun at that size: the solve runs once, not once per man. */
    const GRASPS = new Map(), SIZE_STEP = 40;                  // hand sizes in steps of 2.5%
    function graspKey(spec, k, which) {
      const g = spec._g, own = which === "f" || !g.hold;
      return which + "|" + (g.prop.userData.weaponId || "") + "|" + JSON.stringify(own ? g.h : g.hold) + "|" + (own ? g.M.elements.map(function (e) { return e.toFixed(4); }).join(",") : "") + "|" + Math.round(Math.log(k) * SIZE_STEP);
    }
    // is it worked out how his hands close on that gun, and how somebody at least holds it (holdFor)?
    function gripsKnown(ch, prop) {
      const spec = specOf(prop), hand = handOf(ch, 1); if (!spec || !hand || !readyOk(ch, prop)) return true;
      const id = idOf(prop); if (!LIKE.has(id + "|0|") || !LIKE.has(id + "|0|low")) return false;
      const k = hand.userData.fit.s / (prop.scale.x || 1);
      return spec._k === k || GRASPS.has(graspKey(spec, k, "f")) && (!spec.sup || GRASPS.has(graspKey(spec, k, "s")));
    }
    function graspOf(spec, k, which) { const it = graspSteps(spec, k, which); let r; while (!(r = it.next()).done); return r.value; }
    function* graspSteps(spec, k, which) {
      const cup = which === "s" && !spec._g.hold;               // (it closes on the other hand: solved where that one was, in the grip's own space)
      const H = CBZ.fpHands, g = spec._g, f = which === "f", M = f || cup ? g.M : null, kk = Math.exp(Math.round(Math.log(k) * SIZE_STEP) / SIZE_STEP);
      const key = graspKey(spec, k, which);
      let R = GRASPS.get(key);
      if (R) return R;
      // (the fire grip is solved in its owner's own space: the taser builds it in a 0.82 group)
      const solids = H.solidsOf(g.prop, f || cup ? g.owner : g.prop);
      const gs = f ? H.fireGraspSpec(g.h, kk / g.sc, solids) : cup ? H.supportGraspSpec(null, kk / g.sc, (yield* graspSteps(spec, k, "f")).raw) : H.supportGraspSpec(g.hold, kk);
      gs.solids = solids;
      const G = yield* H.graspSteps(gs), q = G.q.clone(), p = G.p.clone();
      let ks = G.k;
      if (M) {
        const t = V(0, 0, 0), r = new THREE.Quaternion(), sv = V(0, 0, 0);
        M.decompose(t, r, sv);
        q.premultiply(r); p.applyMatrix4(M); ks *= sv.x;
      }
      if ((R = GRASPS.get(key))) return R;                      // (closed meanwhile by somebody who could not wait)
      const qi = q.clone().invert();
      // toH: a point of the gun (prop space) in the hand's own frame (hand metres)
      R = { raw: f ? G : null, at: cup ? gs.at.clone().applyMatrix4(M) : null, q: q, pose: H.registerPose(G.pose), shot: G.shot ? H.registerPose(G.shot) : null, toH: inHand(p, qi, 1 / ks) };
      GRASPS.set(key, R);
      return R;
    }
    const handOf = (ch, side) => {
      const part = ch && ch.parts && (side < 0 ? ch.parts.la : ch.parts.ra);
      const cap = part && part.userData && part.userData.cap;
      return cap && cap.userData && cap.userData.fit ? cap : null;
    };

    /* ---- THE FIRING HAND: the fist where the arm is, the gun in the fist --
       aimed = the gun's world orientation is the aim (player presenting): it
       never turns; the elbow swivels instead. Otherwise the gun turns with the
       fist where the wrist would have to bend past its range. */
    const _gq = new THREE.Quaternion(), _lq = new THREE.Quaternion(), _hq = new THREE.Quaternion();
    const _iq = new THREE.Quaternion(), _jq = new THREE.Quaternion(), _pq = new THREE.Quaternion();
    const _w = new THREE.Vector3(), _c = new THREE.Vector3(), _o = new THREE.Vector3(), _s = new THREE.Vector3();
    // fireBend, supBend: rad each hand was asked beyond its wrist's range
    const last = { fireBend: 0, supBend: 0, supGap: 0, slide: 0 };
    // the hand's own frame (_hq), for the arm that has to end in it
    const HELD = { x: V(0, 0, 0), n: V(0, 0, 0), f: V(0, 0, 0), held: true };
    function heldFrame() { HELD.x.set(1, 0, 0).applyQuaternion(_hq); HELD.n.set(0, 1, 0).applyQuaternion(_hq); HELD.f.set(0, 0, -1).applyQuaternion(_hq); return HELD; }
    // _hq as this elbow's wrist lets it be (what character.js draws); returns what was asked beyond it
    function inRange(low) {
      low.getWorldQuaternion(_lq);
      _iq.copy(_lq).invert().multiply(_hq);
      if (!CBZ.human.wristLimit(_iq, _jq)) return 0;
      _hq.copy(_lq).multiply(_jq);
      return _iq.angleTo(_jq);
    }
    // the hand worn at its crease, as _hq
    function wear(ch, hand, arm) {
      hand.quaternion.copy(_lq).invert().multiply(_hq);
      if (CBZ.charWristTwist) CBZ.charWristTwist(ch, arm);        // the forearm pronates with the hand
      hand.position.set(0, hand.userData.fit.wristY, 0);
    }
    /* the arm to a hand that must be at world point `cw` (its own point `h`) and
       lie as _hq: a few rounds, the hand's give and the arm against each other */
    function armUnder(ch, hand, arm, cw, h, rounds, blend) {
      const low = hand.parent, x = _jqW.copy(_hq);
      let past = 0;
      for (let i = 0; i <= rounds; i++) {
        _hq.copy(x); past = inRange(low);
        if (i === rounds) break;
        low.updateWorldMatrix(true, false);
        _s.setFromMatrixScale(low.matrixWorld);
        _w.copy(h).multiplyScalar(hand.userData.fit.s * _s.x).applyQuaternion(_hq);
        _w.subVectors(cw, _w);
        if (arm === "l") inReach(ch, _w);
        _hq.copy(x);
        CBZ.charArmTo.wrist(ch, _w, arm, null, blend == null ? 1 : blend, heldFrame());
      }
      return past;
    }
    const _jqW = new THREE.Quaternion();
    function fire(ch, prop, aimed, lift) {
      const spec = specOf(prop), hand = handOf(ch, 1);
      if (!spec || !hand || !prop.parent) return null;
      const fit = hand.userData.fit, low = hand.parent;
      const z = sized(spec, fit.s / (prop.scale.x || 1));
      if (ch.setHandPose) ch.setHandPose("r", trig(ch, z));
      prop.getWorldQuaternion(_gq);
      _hq.copy(_gq).multiply(z.fQ);
      // The wrist stays where the arm has it (plus the ground-rest lift, which
      // rides the arm); the elbow swings round under it. Every frame, not "when
      // the bend is bad": a switch on a threshold flickers. (A carried gun hangs
      // from the arm: its forearm only follows the hand.)
      CBZ.charArmTo.crease(ch, "r", _w);
      if (lift) _w.y += lift;
      if (aimed) CBZ.charArmTo.wrist(ch, _w, "r", null, 1, heldFrame());
      else CBZ.charArmTo.wrist(ch, _w, "r", _s.set(0, 0, 1).applyQuaternion(_hq), 1);
      last.fireBend = inRange(low);
      if (!aimed && last.fireBend) _gq.copy(_hq).multiply(_jq.copy(z.fQ).invert());
      wear(ch, hand, "r");
      // the gun: its grip centre in the fist's
      hand.updateMatrixWorld(true);
      hand.localToWorld(_c.copy(z.fH));
      prop.parent.updateWorldMatrix(true, false);
      prop.parent.matrixWorld.decompose(_w, _pq, _s);
      const ps = (prop.scale.x || 1) * _s.x;
      _o.copy(z.fc).multiplyScalar(ps).applyQuaternion(_gq);
      _w.copy(_c).sub(_o);
      prop.parent.worldToLocal(_w);
      prop.position.copy(_w);
      prop.quaternion.copy(_pq.invert()).multiply(_gq);
      return last.fireBend;
    }
    /* A hand that is holding something, carried to a new place (its crease at
       world point `at`) as it lies: the arm follows, the hand does not turn. */
    function moveHand(ch, arm, at) {
      const hand = handOf(ch, arm === "l" ? -1 : 1);
      if (!hand) return;
      hand.getWorldQuaternion(_hq);
      CBZ.charArmTo.wrist(ch, at, arm, null, 1, heldFrame());
      inRange(hand.parent);
      wear(ch, hand, arm);
    }

    /* ---- GRIP-TO-BUTT, in model units, off the weapon's own geometry --------
       The shared model convention runs the barrel down -Z from a grip at the
       origin, so the +Z extent IS the buttpad. Measured once per prop from its
       LOCAL bounds (a world box would rotate with the aim). */
    const _bb = new THREE.Box3(), _bbInv = new THREE.Matrix4(), _bbM = new THREE.Matrix4();
    /* MEASURED ONCE PER MODEL, NOT ONCE PER MAN. Every man's rifle is a model of its own
       out of the same shared parts, and its butt and its outline (every vertex of fifty
       parts, 3 to 7 ms) were measured again for each man who drew one, in the step he
       drew. Two guns of the same shown parts in the same places are one gun: the parts'
       numbers and places are the key, so a sight or a stock fitted to one of them is
       another gun. */
    const FACTS = new Map();
    function factsOf(prop) {
      let k = "", h = 2166136261;
      const eat = function (v) { h = Math.imul(h ^ Math.round(v * 1e4), 16777619); };
      (function walk(o, top) {
        if (!top) { const p = o.position, q = o.quaternion, s = o.scale; eat(p.x); eat(p.y); eat(p.z); eat(q.x); eat(q.y); eat(q.z); eat(q.w); eat(s.x); eat(s.y); eat(s.z); }
        if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) { const seen = o.visible !== false; k += seen ? "," + o.geometry.id : ""; eat(seen ? o.geometry.attributes.position.count : 7); }
        for (let i = 0; i < o.children.length; i++) walk(o.children[i], false);
        eat(o.children.length);
      })(prop, true);
      k = h + k;
      let F = FACTS.get(k);
      if (!F) { if (FACTS.size > 128) FACTS.clear(); FACTS.set(k, F = {}); }
      return F;
    }
    function stockZ(prop) {
      const ud = prop.userData;
      if (ud._stockZ != null) return ud._stockZ;
      // a launcher whose tube runs on past the shoulder (the RPG-7's venturi
      // sits half a metre behind the man) names its own shoulder point
      if (ud.shoulderZ != null) return (ud._stockZ = ud.shoulderZ / (prop.scale.x || 1));
      prop.updateWorldMatrix(true, true);
      _bbInv.copy(prop.matrixWorld).invert();
      let maxZ = 0;
      prop.traverse(function (o) {
        if (!o.isMesh || !o.geometry) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        _bb.copy(o.geometry.boundingBox);
        _bbM.multiplyMatrices(_bbInv, o.matrixWorld);
        _bb.applyMatrix4(_bbM);
        if (_bb.max.z > maxZ) maxZ = _bb.max.z;
      });
      // prop space is pre-scale: model units = this / prop.scale
      ud._stockZ = maxZ / (prop.scale.x || 1);
      return ud._stockZ;
    }

    /* The butt plate's centre, in the prop's own (model) units: the middle of
       the drawn rear face (every vertex within 6 mm of the rearmost). A
       launcher that names its shoulder point (shoulderZ) rests there. */
    function buttPlate(prop) {
      const ud = prop.userData;
      if (ud._buttPlate) return ud._buttPlate;
      if (ud.shoulderZ != null) return (ud._buttPlate = new THREE.Vector3(0, 0, ud.shoulderZ));
      const F = factsOf(prop); if (F.butt) return (ud._buttPlate = F.butt);
      prop.updateWorldMatrix(true, true);
      _bbInv.copy(prop.matrixWorld).invert();
      const pts = [], v = new THREE.Vector3();
      let maxZ = -Infinity;
      prop.traverse(function (o) {
        const pos = o.isMesh && o.visible !== false && o.geometry && o.geometry.attributes && o.geometry.attributes.position;
        if (!pos) return;
        _bbM.multiplyMatrices(_bbInv, o.matrixWorld);
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(_bbM);
          pts.push(v.x, v.y, v.z);
          if (v.z > maxZ) maxZ = v.z;
        }
      });
      const c = new THREE.Vector3();
      let n = 0;
      for (let i = 0; i < pts.length; i += 3) if (pts[i + 2] > maxZ - 0.012) { c.x += pts[i]; c.y += pts[i + 1]; c.z += pts[i + 2]; n++; }
      return (ud._buttPlate = F.butt = n ? c.multiplyScalar(1 / n) : new THREE.Vector3(0, 0, Math.max(0, maxZ)));
    }

    /* ---- NPC READY: BOTH HANDS ON THE GUN, SOLVED ONCE, THEN COPIED --------
       The old ready pose was a table of Euler angles with the barrel run down
       the forearm: every NPC long gun was held out at arm's length like a
       pistol, its handguard a metre from the off shoulder (the off hand
       "held" it 25 cm behind, in the air), and a pistol's cup hand fell 18 cm
       short. An NPC's ready pose is FIXED in its own body frame (setReadyPose
       writes absolute angles and nothing aims the pitch), so the right answer
       is also fixed there — solve it once per (body, gun) with the same
       machinery the player uses, cache the joint values, and copy them:
         · a LONG gun is shouldered: the body BLADED (support shoulder forward,
           the neck turned back onto the sights), the butt at the shoulder
           pocket toward the chest, the barrel straight down-range;
         · a HANDGUN is one hand (CBZ.holds): the arm out from its shoulder,
           elbow soft, the off arm free;
         · the firing arm is solved so the fist wraps the grip, the gun seated
           in it; a long gun's off arm is solved onto the handguard / foregrip.
       Per frame this is copies — no solve, for every armed NPC, not a
       budgeted few. */
    // (0.60 turned the gun 34 degrees across the chest: the firing fist came
    // to the breastbone and that forearm folded back over its own upper arm)
    const BLADE = 0.42, BLADE_NECK = 0.85;
    /* THE BUTT IN THE SHOULDER POCKET. The ready solve sat the butt 38% of
       the way across to the OTHER shoulder, 5 cm (rig) under the joint, and
       let its search walk the gun up to 26 cm out from the chest to buy the
       support hand its reach: the butt on the breastbone 10-15 cm off the
       body and, on the shotgun, the gun at arm's length. The support hand no
       longer pulls the shoulder out of its socket for reach (inReach): where
       a long handguard is past the arm it lands further back along it
       (supportLand) — so the butt can stay where a shooter puts it: in the
       hollow just inboard of the firing shoulder joint, at its height, the
       search only nudging it (2-7 cm out, a little further inboard). */
    const POCKET_IN = 0.14, POCKET_Y = 0.08;   // share of the way to the other shoulder; rig units above the joint
    /* THE SIGHTS COME TO THE EYE: a presented gun's butt goes as far in and as high
       as brings its own sights before the right eye of a head that is down on the
       stock (weld), within what a shoulder takes. */
    const EYE_AT = new THREE.Vector3(-0.105, 0.300, 0.228), EYE_IN = 0.012, HEAD_UP = 0.8;      // in the head's own units; the eye this much inside the line; share of the barrel's pitch
    const IN_LIM = [POCKET_IN, 0.31], UP_LIM = [0.03, 0.125];
    const _pe = new THREE.Euler(), _pE = new THREE.Vector3(), _pX = new THREE.Vector3(), _pY = new THREE.Vector3(), _pB = new THREE.Vector3(), _pocket = [0, 0];
    // the middle of the eye's end of the gun's own sight, prop units: the rearmost of its top 3 cm
    function sightY(prop) {
      const F = factsOf(prop); if (F.sightY != null) return F.sightY;
      const S = gunSamples(prop), cm = 0.014 / (prop.scale.x || 1);
      let top = -Infinity, back = -Infinity, y = 0, n = 0;
      for (let i = 0; i < S.length; i += 3) if (Math.abs(S[i]) < 3 * cm && S[i + 1] > top) top = S[i + 1];
      for (let i = 0; i < S.length; i += 3) if (Math.abs(S[i]) < 3 * cm && S[i + 1] > top - 3 * cm && S[i + 2] > back) back = S[i + 2];
      for (let i = 0; i < S.length; i += 3) if (Math.abs(S[i]) < 3 * cm && S[i + 1] > top - 3 * cm && S[i + 2] > back - cm) { y += S[i + 1]; n++; }
      return (F.sightY = n ? y / n : top);
    }
    function pocketFor(ch, prop, blade, elev, k) {
      const ra = ch.parts.ra.position, la = ch.parts.la.position, nk = ch.neck, w = ch._weldK || 0;
      _pocket[0] = POCKET_IN; _pocket[1] = POCKET_Y;
      if (!nk) return _pocket;
      _pE.copy(EYE_AT).multiply(nk.scale).applyEuler(_pe.set(NOD * k - HEAD_UP * elev, blade * BLADE_NECK, TILT * k)).add(nk.position);
      _pE.y += HEAD_DOWN * (w - k); _pE.z += HEAD_ON * (k - w);
      _pX.set(1, 0, 0).applyQuaternion(_rbq); _pY.set(0, 1, 0).applyQuaternion(_rbq);
      const h = (sightY(prop) - buttPlate(prop).y) * (prop.scale.x || 1);
      let q = POCKET_IN, up = POCKET_Y;
      for (let i = 0; i < 4; i++) {
        _pB.lerpVectors(ra, la, q); _pB.y += up; _pB.z = pocketZ(ch, _pB.x, _pB.y);
        _pB.subVectors(_pE, _pB);
        q += (_pB.dot(_pX) + EYE_IN) / (_pX.x * (la.x - ra.x)); q = Math.max(IN_LIM[0], Math.min(IN_LIM[1], q));
        up += (_pB.dot(_pY) - h) / _pY.y; up = Math.max(UP_LIM[0], Math.min(UP_LIM[1], up));
      }
      _pocket[0] = q; _pocket[1] = up;
      return _pocket;
    }
    const TWO_REACH = 0.96, TWO_LOW = { reach: 0.80, drop: 0.10, out: 0.62, down: 0.52, pitch: 0.92 };      // shares of the arm; rig units; radians down
    const ONE_HAND_REACH = 0.93;      // share of the arm (shoulder to crease) a one-hand aim holds out
    const _rd = new THREE.Vector3(), _ro = new THREE.Vector3(), _rc = new THREE.Vector3();
    const _rbq = new THREE.Quaternion(), _rwq = new THREE.Quaternion(), _rm = new THREE.Matrix4();
    const _r0 = new THREE.Vector3(0, 0, 0), _rUp = new THREE.Vector3(0, 1, 0), _rX = new THREE.Vector3(1, 0, 0), _rpa = new THREE.Vector3();
    function seatProp(prop, worldPos, worldQ) {
      prop.parent.updateWorldMatrix(true, false);
      prop.parent.getWorldQuaternion(_pq);
      prop.quaternion.copy(_pq.invert()).multiply(worldQ);
      prop.position.copy(worldPos);
      prop.parent.worldToLocal(prop.position);
    }
    /* the shoulder pocket's depth at body-frame (x, y): the front of the body
       as WORN (entities/character.js charArmTo.bodyFront: the shaped chest,
       and a plate carrier or webbing over it), never inside it */
    function pocketZ(ch, x, y) {
      const f = CBZ.charArmTo && CBZ.charArmTo.bodyFront ? CBZ.charArmTo.bodyFront(ch, x, y) : null;
      const box = ((ch.profile && ch.profile.torsoD) || 0.5) * 0.5;
      return f == null ? box : f + 0.012;
    }
    /* how deep the drawn gun sits inside the body as worn (body units): its
       own vertices, thinned to a 2 cm lattice once per prop, against
       charArmTo.bodyPen — a stock pitched down into the chest, a launcher
       tube laid through the shoulder */
    const _gbM = new THREE.Matrix4(), _gbP = new THREE.Vector3(), _ros = new THREE.Vector3();
    function gunSamples(prop) {
      const ud = prop.userData;
      if (ud._bodySamples) return ud._bodySamples;
      const F = factsOf(prop); if (F.samples) return (ud._bodySamples = F.samples);
      const seen = new Set(), pts = [];
      prop.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(prop.matrixWorld).invert(), m = new THREE.Matrix4(), v = new THREE.Vector3();
      prop.traverse(function (o) {
        const pos = o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position;
        if (!pos || o.visible === false) return;
        m.multiplyMatrices(inv, o.matrixWorld);
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(m);
          const k = (Math.round(v.x / 0.002) * 65536 + Math.round(v.y / 0.002)) * 65536 + Math.round(v.z / 0.002);      // (one number for the three: 65 m either way before two could meet)
          if (seen.has(k)) continue;
          seen.add(k); pts.push(v.x, v.y, v.z);
        }
      });
      return (ud._bodySamples = F.samples = new Float32Array(pts));
    }
    function gunInBody(ch, prop) {
      if (!CBZ.charArmTo || !CBZ.charArmTo.bodyPen || !ch.body) return 0;
      const S = gunSamples(prop);
      ch.body.updateWorldMatrix(true, false);
      prop.updateWorldMatrix(true, false);
      _gbM.copy(ch.body.matrixWorld).invert().multiply(prop.matrixWorld);
      let pen = 0;
      const V = CBZ.charArmTo.bodyVolume(ch);
      /* (most of a gun is in front of him: a point further forward or back than anything
         he is cannot be in him, and is not asked about. Some 25,000 points a hold tried,
         up to twenty holds tried: 8 to 14 ms in the step a man first drew.) */
      const e = _gbM.elements, zf = V ? V.zf : -Infinity, zb = V ? V.zb : Infinity;
      for (let i = 0; i < S.length; i += 3) {
        const x = S[i], y = S[i + 1], z = S[i + 2], w = e[2] * x + e[6] * y + e[10] * z + e[14];
        if (w >= zf || w <= zb) continue;
        _gbP.set(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], w);
        const q = CBZ.charArmTo.bodyPen(ch, _gbP, 0, V);
        if (q > pen) pen = q;
      }
      return pen;
    }
    /* LOW READY (the player's carry, systems/gunhands.js): the same hold, the
       stock still in the shoulder pocket and both hands on the gun, the muzzle
       dropped ~37 degrees and turned a touch across the body, the torso only
       lightly bladed so a walk still reads as a walk. A pistol keeps its one-
       hand carry beside the thigh (the arm hangs; nothing to solve).
       CROUCHED ("lowc") the muzzle drops only half as far: the compressed low
       ready. At 37 degrees a crouched teen's rifle muzzle was in the ground,
       the ground rest lifted the whole gun 30 cm up into the chest and the
       off arm, walked back along the receiver after it, went 2 cm into the
       ribs (gun-hold-check, carry-crouch). */
    /* (`drop`: rig units the butt comes DOWN out of the pocket in a carry. It
       stayed in the pocket, 6 cm over the joint, so a carried shotgun's stock
       sat beside the jaw with the firing fist at the chin and that elbow out
       level with the shoulder. A carried long gun's butt rides under the
       collarbone toward the armpit, the fist at the breastbone, the elbow
       down.) */
    /* (`inb`: where across the chest the dropped butt rides. A presented gun's
       butt is in the pocket, 14% of the way to the other shoulder; dropped 14
       cm below that it landed on the PECTORAL, which stands 4-5 cm further
       forward than the pocket, and with the muzzle down the plate's toe
       rested there: the top of the butt stood 9 cm in front of the shoulder.
       Carried, the butt rides further out, in the hollow between the chest
       and the arm, where the body is as far back as the pocket itself.) */
    const LOW = { pitch: 0.58, yaw: 0.18, blade: 0.26, drop: 0.20, inb: 0.04 };
    const LOW_CROUCH = { pitch: 0.22, yaw: 0.30, blade: 0.26, drop: 0.10, inb: 0.04 };
    /* THE OTHER TWO CARRIES (entities/soldier.js asks for them by name): the
       same hold, the stock still in the pocket and both hands on the gun —
       only where the muzzle goes differs.
         HIGH READY  muzzle up ~30 degrees in front of the face, the body
                     barely bladed: moving through a building, a man who
                     expects to shoot at head height in the next second.
         PATROL      the slung carry: muzzle down ~55 degrees and across the
                     body, the hands resting on it, the torso square — a long
                     walk with nothing in front of you yet. */
    const HIGH = { pitch: -0.52, yaw: 0.14, blade: 0.20 };
    const PATROL = { pitch: 0.95, yaw: 0.62, blade: 0.08, drop: 0.24, inb: 0.04 };
    // folded down behind a wall: the butt under his arm against the ribs, the muzzle up beside his face
    const DUCK = { pitch: -1.2, yaw: 0.10, blade: 0.12, drop: 0.30, inb: 0.02 };
    const CARRY_MODES = { low: LOW, lowc: LOW_CROUCH, high: HIGH, duck: DUCK, patrol: PATROL };
    // (soft: with a pause after every try, his arms and the gun put back meanwhile: { put(), ok() }. holdSteps, below)
    function solveReady(ch, prop, spec, C, pitch, mode, force) { const it = solveSteps(ch, prop, spec, C, pitch, mode, force); let r; while (!(r = it.next()).done); return r.value; }
    function* solveSteps(ch, prop, spec, C, pitch, mode, force, soft) {
      maySolve(ch); solves++;
      const low0 = !!CARRY_MODES[mode];
      const LW = CARRY_MODES[mode] || LOW;
      const two = !!spec.sup && stockZ(prop) * (prop.scale.x || 1) <= 0.26;      // a pistol in both hands
      const elev = -(low0 ? (two ? TWO_LOW.pitch : LW.pitch) : (pitch || 0));          // combat's convention: negative pitch = barrel up
      const body = ch.body, ra = ch.parts.ra, la = ch.parts.la;
      const hr = handOf(ch, 1), fit = hr.userData.fit;
      const z = sized(spec, fit.s / (prop.scale.x || 1));
      const stock = stockZ(prop) * (prop.scale.x || 1);        // rig (body) units
      const long = stock > 0.26;
      const blade = long ? (low0 ? LW.blade : BLADE) : 0;
      // a one-handed gun leaves the off arm to whoever had it: put it back after
      const laKeep = [la.quaternion.clone(), la.position.z, la.userData.low.rotation.clone(), la.userData._armRestZ];
      ra.position.z = 0; la.position.z = 0;
      if (CBZ.charArmTo.rest) { CBZ.charArmTo.rest(ch, "r", 0); CBZ.charArmTo.rest(ch, "l", 0); }
      // the gun in the BODY frame: down-range once the body is bladed
      const yaw = blade + (low0 && !two ? LW.yaw : 0);
      const aim = function () {
        _rd.set(Math.sin(yaw) * Math.cos(elev), Math.sin(elev), Math.cos(yaw) * Math.cos(elev));
        _rm.lookAt(_r0, _rd, _rUp);
        _rbq.setFromRotationMatrix(_rm);
      };
      aim();
      const welded = !long || low0 ? 0 : prop.userData.shoulderZ != null ? 0.45 : 1, pocket = long && !low0 && welded === 1 ? pocketFor(ch, prop, blade, elev, 1).slice() : [POCKET_IN, POCKET_Y];
      let fireBend = 0;
      let standOut = 0;              // how far the last attempt's gun was stood off the body (rig units)
      const attempt = function (inb, fwd, prot, lift) {
        // every attempt starts from the same hanging arms, so the answer is a
        // function of the body and the gun alone. `prot` rolls both shoulders
        // forward (scapular protraction: what a man in a plate carrier spends
        // to get his arms round it and onto the gun)
        ra.position.z = 0; la.position.z = 0;
        if (CBZ.charArmTo.rest) { CBZ.charArmTo.rest(ch, "r", prot || 0); CBZ.charArmTo.rest(ch, "l", prot || 0); }
        ra.quaternion.identity(); la.quaternion.identity();
        ra.userData.low.rotation.set(-0.2, 0, 0); la.userData.low.rotation.set(-0.2, 0, 0);
        _ro.lerpVectors(ra.position, la.position, inb);
        // the butt sits IN the shoulder pocket: on the FRONT of the body as
        // worn (the shaped chest, or the plate carrier strapped over it), not
        // at the shoulder joint's centre inside the torso
        if (long) {
          _ro.y += pocket[1] - (low0 ? LW.drop || 0 : 0); _ro.z = pocketZ(ch, _ro.x, _ro.y);
          // the butt PLATE'S CENTRE on the pocket: the plate as drawn (its
          // drop below the bore line included) at the gun's drawn scale. (It
          // was the bore line's end at the model's UNSCALED length: with the
          // prop drawn at 0.72-0.88 of its model units the butt stood 5-13
          // cm in front of the shoulder, and a dropped stock 5 cm low.)
          _rpa.copy(buttPlate(prop)).multiplyScalar(prop.scale.x || 1).applyQuaternion(_rbq);
          _ro.sub(_rpa).addScaledVector(_rd, fwd || 0);
        }
        else if (spec.sup) {
          /* BOTH HANDS (drilledHold). The gun is in front of the middle of him,
             the arms out to it from both shoulders. Aimed, its sights are on the
             line from his eye down the range, the elbows just off straight.
             Not aimed, it has come in and down over the buckle with the muzzle
             at the ground in front of his feet, the elbows at his ribs. */
          _rpa.copy(z.fH);
          const hx = (la.position.x - ra.position.x) / 2, arm = -ra.userData.low.position.y - fit.wristY;
          const out = Math.sqrt(Math.max(0.01, (arm * (low0 ? TWO_LOW.reach : TWO_REACH)) ** 2 - hx * hx)) + _rpa.length() * fit.s + (fwd || 0);
          if (low0) { _ro.y -= TWO_LOW.drop; _ro.z += out * TWO_LOW.out; _ro.y -= out * TWO_LOW.down; }
          else {
            const nk = ch.neck, up = nk ? nk.position.y + EYE_AT.y * nk.scale.y * 0.86 - ra.position.y - sightY(prop) * (prop.scale.x || 1) : 0.2;
            _ro.y += Math.max(0.05, Math.min(0.42, up)) * Math.cos(elev);
            _ro.addScaledVector(_rd, Math.sqrt(Math.max(0.01, out * out - up * up * 0.6)));
          }
          _ro.y += lift || 0;
        }
        else {
          /* ONE HAND (CBZ.holds: a handgun in a body's hands). The arm goes
             OUT from its own shoulder down the aim, a touch inboard so the
             sights come under the eye, the elbow soft (ONE_HAND_REACH of the
             arm), the off arm left to whoever has it. Pitched, the arm swings
             from the shoulder like a boom: the gun stays at arm's length. */
          // the crease at ONE_HAND_REACH of the arm, the grip a fist ahead of it
          _rpa.copy(z.fH);
          const reach = (-ra.userData.low.position.y - fit.wristY) * ONE_HAND_REACH + _rpa.length() * fit.s;
          _rpa.copy(_rd).multiplyScalar(reach + (fwd || 0));
          _ro.add(_rpa);
          _ro.y += lift || 0;
        }
        body.updateWorldMatrix(true, false);
        body.getWorldQuaternion(_rwq);
        _rwq.multiply(_rbq);                                      // gun, world
        _gq.copy(_rwq);
        // THE GUN IS NEVER INSIDE THE BODY: a stock pitched down pivots its
        // toe back into the chest (or the plate carrier on it), a launcher
        // tube lies through the shoulder. Stand it off the body by exactly
        // what it is inside (a launcher UP onto the shoulder it rests on,
        // anything else out along the body's facing) before an arm reaches
        // for it.
        _ros.copy(_ro);
        const z0 = _ros.z;
        body.localToWorld(_ro);
        seatProp(prop, _ro, _rwq);
        for (let i = 0; i < 3; i++) {
          const gp = gunInBody(ch, prop);
          if (gp < 0.003) break;
          if (prop.userData.shoulderZ != null) _ros.y += gp + 0.008; else _ros.z += gp + 0.008;
          _ro.copy(_ros); body.localToWorld(_ro);
          seatProp(prop, _ro, _rwq);
        }
        standOut = _ros.z - z0;
        _ro.copy(_ros);
        _rc.copy(z.fc).multiplyScalar(prop.scale.x || 1).applyQuaternion(_rbq).add(_ro);
        body.localToWorld(_rc);                                   // the grip centre, world
        body.localToWorld(_ro);
        seatProp(prop, _ro, _rwq);
        // the firing arm to the grip
        if (ch.setHandPose) ch.setHandPose("r", z.fPose);
        _gq.copy(_rwq); _hq.copy(_gq).multiply(z.fQ);
        armUnder(ch, hr, "r", _rc, z.fH, 3, 1);
        seatProp(prop, _ro, _rwq);
        fire(ch, prop, true, 0);                                  // fist on the grip, gun in the fist, still down-range
        // the fist can draw the gun back into the body seating it: out again
        for (let i = 0; i < 4; i++) {
          const gp = gunInBody(ch, prop);
          if (gp < 0.002) break;
          CBZ.charArmTo.crease(ch, "r", _w);
          _s.set(0, 0, 0); body.localToWorld(_s);
          if (prop.userData.shoulderZ != null) _rpa.set(0, gp + 0.008, 0); else _rpa.set(0, 0, gp + 0.008);
          body.localToWorld(_rpa).sub(_s);
          moveHand(ch, "r", _o.copy(_w).add(_rpa));
          prop.getWorldPosition(_ro);
          seatProp(prop, _ro, _rwq);                              // still down-range
          fire(ch, prop, true, 0);
        }
        fireBend = last.fireBend;
        return supportLand(ch, prop, 1, LANDED, 6, null);
      };
      /* THE BEST HOLD THIS BODY CAN MAKE, AS WORN. The first attempt is the
         textbook one (the butt in the pocket / a handgun at arm's length);
         if the arms then run into the body or its kit, or the support hand
         can't reach, the gun is tried further out (fwd), further inboard
         (inb), up over the kit (lift, one hand) and with the shoulders
         rolled forward (prot), and the attempt that leaves the least arm
         inside the body and the support hand on the gun wins. Solved once per body + gun +
         pitch level, so the search costs nothing per frame. */
      const inb0 = two ? 0.5 : long ? (low0 && LW.inb != null ? LW.inb : pocket[0]) : CBZ.riotShield && CBZ.riotShield.held(ch) ? -0.11 : 0.10;
      const inBody = function () {
        // (a one-handed gun's off arm is not this solve's: it goes back after)
        const ar = CBZ.charArmTo.armPen ? Math.max(spec.sup ? CBZ.charArmTo.armPen(ch, "l") : 0, CBZ.charArmTo.armPen(ch, "r")) : 0;
        return Math.max(ar, gunInBody(ch, prop));
      };
      // the support hand ON the gun is not negotiable (a miss costs more than
      // any amount of arm in the body); then the least arm/gun inside the
      // body; then the textbook placement
      const score = function (g, pen, fwd, inb, prot, lift) {
        return (g != null && spec.sup && g > 0.012 ? 10 + g * 20 : 0) + Math.max(0, fireBend - PAST) * 8 + (spec.sup ? Math.max(0, last.supBend - PAST) * 4 : 0) +
          pen * 12 + Math.abs(fwd) * 0.08 + Math.abs(inb - inb0) * 0.05 + prot * 0.10 + Math.abs(lift) * 0.06 +
          // a carried long gun's butt stays on the body: a spot that stands it off costs
          (low0 && long ? standOut * 1.5 : 0);
      };
      const place = { inb: inb0, fwd: 0, prot: 0, lift: 0 };
      // `force`: this placement and no search (a split between two levels,
      // pitchNpc's bracket(): the same hold as its neighbours, at its pitch)
      if (force) Object.assign(place, force);
      let gap = attempt(place.inb, place.fwd, place.prot, place.lift);

      const PEN_OK = 0.004;
      let best = { s: score(gap, inBody(), place.fwd, place.inb, place.prot, place.lift), inb: place.inb, fwd: place.fwd, prot: place.prot, lift: place.lift };
      const GOOD = PEN_OK * 12 + 0.03;
      if (!force && best.s > GOOD) {
        /* COORDINATE DESCENT, cheapest change first (a full grid is hundreds of
           arm solves: a hitch the first time a squad draws): how far out from
           the chest; how far inboard; (a compact) how far back; (a pistol) up
           toward the eyes so the arms run over the kit; and last the shoulders
           rolled forward. Each axis is swept holding the best of the others,
           twice round. */
        // (one hand: nearer the body is a more bent elbow; up is the arm over
        // a plate carrier's shoulder)
        const AX = long ? [
          ["fwd", [0, 0.02, 0.04, 0.07]],
          // (a carry starts further out: it comes inboard in small steps, through the pocket)
          ["inb", inb0 < POCKET_IN ? [inb0, (inb0 + POCKET_IN) / 2, POCKET_IN, POCKET_IN + 0.08, POCKET_IN + 0.16, POCKET_IN + 0.24]
            : [inb0, inb0 - 0.07, POCKET_IN, 0.07, 0, -0.07, inb0 + 0.08, inb0 + 0.16, inb0 + 0.24]],
        ] : [
          ["fwd", two ? [0, 0.04, 0.08, -0.05, -0.10] : [0, -0.03, -0.06, 0.02]],
          ["inb", two ? [0.5, 0.42, 0.58, 0.34] : inb0 < 0 ? [inb0, inb0 - 0.05, inb0 + 0.05] : [0.10, 0.04, 0.16, 0.22, 0]],
          ["lift", [0, 0.04, 0.08, -0.04]],
        ];
        AX.push(["prot", [0, 0.05, 0.10]]);
        const tried = new Set([[best.fwd, best.inb, best.lift, best.prot].join()]);
        for (let round = 0; round < 2 && best.s > GOOD; round++) {
          for (const [k, vals] of AX) {
            for (const v of vals) {
              const c = Object.assign({}, best);
              c[k] = v;
              const id = [c.fwd, c.inb, c.lift, c.prot].join();
              if (tried.has(id)) continue;
              tried.add(id);
              if (soft) { soft.put(); yield; if (!soft.ok()) return null; aim(); }
              const g = attempt(c.inb, c.fwd, c.prot, c.lift);
              c.s = score(g, inBody(), c.fwd, c.inb, c.prot, c.lift);
              if (c.s < best.s - 1e-4) best = c;
            }
            if (best.s <= GOOD) break;
          }
        }
        if (soft) { soft.put(); yield; if (!soft.ok()) return null; aim(); }
        gap = attempt(best.inb, best.fwd, best.prot, best.lift);
        place.inb = best.inb; place.fwd = best.fwd; place.prot = best.prot; place.lift = best.lift;
      }
      C = C || { raQ: new THREE.Quaternion(), laQ: new THREE.Quaternion(), raL: new THREE.Vector3(), laL: new THREE.Vector3(),
        hrQ: new THREE.Quaternion(), hrP: new THREE.Vector3(), hlQ: new THREE.Quaternion(), hlP: new THREE.Vector3(),
        gQ: new THREE.Quaternion(), gP: new THREE.Vector3() };
      const lowR = ra.userData.low, lowL = la.userData.low, hl = handOf(ch, -1);
      C.s = fit.s; C.blade = blade; C.weld = welded; C.look = low0 ? 0 : HEAD_UP * elev; C.fPose = z.fPose; C.fShot = z.fShot; C.sPose = spec.sup ? z.sPose : null;
      C.raQ.copy(ra.quaternion); C.raZ = ra.position.z; C.raL.set(lowR.rotation.x, lowR.rotation.y, lowR.rotation.z);
      C.laQ.copy(la.quaternion); C.laZ = la.position.z; C.laL.set(lowL.rotation.x, lowL.rotation.y, lowL.rotation.z);
      C.hrQ.copy(hr.quaternion); C.hrP.copy(hr.position);
      if (hl) { C.hlQ.copy(hl.quaternion); C.hlP.copy(hl.position); }
      C.gQ.copy(prop.quaternion); C.gP.copy(prop.position);
      // the barrel as solved, in the body frame (what a blend between levels aims along)
      C.dirB = C.dirB || new THREE.Vector3();
      {
        let o = prop; _rq.identity();
        for (; o && o !== ch.body; o = o.parent) _rq.premultiply(o.quaternion);
        C.dirB.set(0, 0, -1).applyQuaternion(_rq);
      }
      // ..and the fist: where it is, how it lies and where its elbow is, in the same frame
      ch.body.updateWorldMatrix(true, false); hr.updateWorldMatrix(true, false);
      C.wB = ch.body.worldToLocal((C.wB || new THREE.Vector3()).setFromMatrixPosition(hr.matrixWorld));
      C.hB = (C.hB || new THREE.Quaternion()).copy(ch.body.getWorldQuaternion(_rq)).invert().multiply(hr.getWorldQuaternion(_bq));
      C.fB = (C.fB || new THREE.Vector3()).set(0, 1, 0).applyQuaternion(lowR.getWorldQuaternion(_bq)).applyQuaternion(ch.body.getWorldQuaternion(_rq).invert());
      C.fireBend = fireBend; C.supBend = last.supBend; C.supGap = gap; C.slide = last.slide;
      C.hasSupport = !!(spec.sup && hl && gap != null);
      C.inb = place.inb; C.fwd = place.fwd; C.prot = place.prot; C.lift = place.lift;
      if (!C.hasSupport) {
        la.quaternion.copy(laKeep[0]); la.position.z = laKeep[1]; la.userData.low.rotation.copy(laKeep[2]);
        la.userData._armRestZ = laKeep[3];
      }
      return C;
    }
    // the neck counter-turn of a bladed body: a baked offset, backed out when
    // the ready pose stops being asked for (a timeout, so a throttled caller —
    // the warlord battle re-poses engaged men every few frames — does not
    // flicker it)
    const bladed = new Set();
    let readyClock = 0;
    function bakeNeck(ch, want) {
      if (!ch.neck) return;
      ch.neck.rotation.y += want - (ch._bladeNeck || 0);
      ch._bladeNeck = want;
      if (want) { bladed.add(ch); ch._readyAt = readyClock; }
    }
    /* THE CHEEK ON THE STOCK: the head comes down and over to the gun, it does not
       wait up on its neck for the gun, and it tips with the barrel (look: radians up).
       An overlay: animChar lifts it off before it poses the neck. k = how much, 0 .. 1. */
    const NOD = 0.30, TILT = 0.32, HEAD_DOWN = 0.030, HEAD_ON = 0.035;
    function weld(ch, k, look) {
      if (!ch.neck) return;
      const d = k - (ch._weldK || 0), l = (look || 0) - (ch._weldL || 0), r = ch.neck.rotation, p = ch.neck.position;
      r.x += NOD * d - l; r.z += TILT * d; p.y -= HEAD_DOWN * d; p.z += HEAD_ON * d;
      ch._weldK = k; ch._weldL = look || 0;
    }
    function weldTo(ch, want, look) {
      // A draw, the tracker and the fire-time muzzle check can all pose
      // this actor in one tick. Blend from the start of the tick to its
      // FINAL target. The first (usually level) pose used to consume dt,
      // leaving a rifle aimed up a roof with eyes still on the horizon.
      const now = CBZ.now || 0;
      if (ch._weldAt !== now) {
        const dt = Math.min(100, Math.max(0, now - (ch._weldAt == null ? now : ch._weldAt)));
        ch._weldAt = now;
        ch._weldEase = 1 - Math.exp(-0.011 * dt);
        ch._weldV0 = ch._weldV || 0;
        ch._weldU0 = ch._weldU || 0;
      }
      ch._weldV = ch._weldV0 + (want - ch._weldV0) * ch._weldEase; if (Math.abs(ch._weldV) < 1e-3) ch._weldV = 0;
      ch._weldU = ch._weldU0 + ((look || 0) - ch._weldU0) * ch._weldEase; if (Math.abs(ch._weldU) < 1e-3) ch._weldU = 0;
      // A one-handed pistol has no shoulder blade turn, but its head
      // pitch also has to decay after the weapon goes away.
      if (ch._weldU && !ch._bladeNeck) bladed.add(ch);
      weld(ch, ch._weldV, ch._weldU);
    }
    function readyDecay(dt) {
      readyClock += dt || 0.016;
      if (!bladed.size) return;
      bladed.forEach(function (ch) {
        if ((CBZ.now || 0) - (ch._weldAt || 0) > 90 && (ch._weldV || ch._weldU)) { ch._weldAt = (CBZ.now || 0) - (dt || 0.016) * 1000; weldTo(ch, 0, 0); ch._weldAt = (CBZ.now || 0) - 91; }
        if (readyClock - (ch._readyAt || 0) < 0.4) return;
        const w = (ch._bladeNeck || 0) * Math.max(0, 1 - 8 * (dt || 0.016));
        bakeNeck(ch, Math.abs(w) < 1e-3 ? 0 : w);
        if (!ch._bladeNeck && !ch._weldV && !ch._weldU) bladed.delete(ch);
      });
    }
    /* ready(ch, prop, arms): arms = true poses both arms + the blade (the ready
       pose); false seats only the gun in the right fist (the gun is out but
       the arms belong to someone else this frame). */
    const READY = new Map();
    // the body as he wears it; with a riot shield on his other arm a pistol goes out past its edge
    const wornId = (ch) => ((CBZ.charArmTo && CBZ.charArmTo.bodyVolume && CBZ.charArmTo.bodyVolume(ch)) || { id: 0 }).id + (CBZ.riotShield && CBZ.riotShield.held(ch) ? 0.5 : 0);
    const r4 = (v) => Math.round(v * 1e4);
    const idOf = (prop) => prop.userData.weaponId + (prop.userData.drilled ? "+2" : "");      // one gun, two ways to hold it
    function readyKey(ch, prop, hr) {
      const ra = ch.parts.ra, la = ch.parts.la, fit = hr.userData.fit, P = ch.profile || {};
      const sk = ch.sockets || {}, rh = sk.rightHand, tw = sk.thirdPersonWeapon;
      return [idOf(prop), r4(prop.scale.x), r4(fit.s), r4(fit.wristY), r4(ra.userData.low.position.y),
        r4(la.userData.low.position.y), r4(ra.position.x), r4(ra.position.y), r4(la.position.x), r4(la.position.y),
        r4(P.torsoD || 0), r4(P.torsoW || 0), r4(P.waistD || 0),
        rh ? r4(rh.position.y) + ":" + r4(rh.position.z) : "", tw ? r4(tw.position.x) + ":" + r4(tw.position.y) + ":" + r4(tw.position.z) : "",
        // the body AS WORN: a plate carrier changes the answer
        wornId(ch)].join("|");
    }
    /* ONE HOLD A FRAME. A squad that draws, or a street that starts shooting, asked for
       four and five of these in the same step: 12 to 26 ms, felt as a hitch (phone
       profile, Fort Brandt and downtown, 2026-12-22). Now one body a frame gets his own
       answer; the others hold the gun as the last man with the same gun does, for the
       frame or two until it is their turn. The player never waits. */
    const LIKE = new Map();                                    // gun | level | mode -> the last answer anybody got
    let solveAt = -1, solves = 0, standIn = false;
    function maySolve(ch) {
      const f = CBZ._matrixOwnStamp;
      if (f == null || ch === CBZ.playerChar) return true;
      if (f !== solveAt) { solveAt = f; solves = 0; }
      return solves < 1;
    }
    // (the last hold of this gun at this pitch, or the nearest within a fifth of a radian: the first aim up at a window solved the
    // whole man again in the step it was taken, 36 to 66 ms)
    function likeAt(prop, level, mode) {
      const a = idOf(prop) + "|", b = "|" + (mode || "");
      for (let d = 0; d <= 4; d++) { const C = LIKE.get(a + (level + d) + b) || d && LIKE.get(a + (level - d) + b); if (C) return C; }
      return null;
    }
    // getReady, or somebody else's answer for now (standIn says which: do not keep that one)
    function holdFor(ch, prop, spec, hr, level, arms, mode, old) {
      standIn = false;
      if (ch !== CBZ.playerChar && CBZ.inPieces && !CBZ.cardUp && CBZ.game && CBZ.game.state === "playing") {
        // (the last man's hold for the moment, his own as soon as it is worked out: it is up to thirty tries)
        const like = old || likeAt(prop, level, mode), key = like && readyKey(ch, prop, hr) + "|" + level + (mode ? "|" + mode : ""), C = like && READY.get(key);
        if (C) return C;
        if (like) {
          const pending = asking.get(key);
          if (pending) pending.owners.set(ch, prop);
          else if (asking.size < 6) queueHold(key, { owners: new Map([[ch, prop]]), level, mode });
          standIn = true; return like;
        }
      }
      if (maySolve(ch)) return getReady(ch, prop, spec, hr, level, arms, mode);
      const C = READY.get(readyKey(ch, prop, hr) + "|" + level + (mode ? "|" + mode : ""));
      if (C) return C;
      const id = idOf(prop) + "|", near = old || LIKE.get(id + level + "|" + (mode || "")) || LIKE.get(id + "0|" + (mode || ""));
      if (!near) return getReady(ch, prop, spec, hr, level, arms, mode);
      standIn = true;
      return near;
    }
    // the cached solve for this body + gun at one pitch level (0.05 rad steps)
    const PITCH_STEP = 0.05, asking = new Map();
    function queueHold(key, req) {
      const [ch, prop] = req.owners.entries().next().value;
      asking.set(key, req);
      req.job = CBZ.inPieces((function* () {
        try {
          if (!READY.has(key)) yield* holdSteps(ch, prop, [[req.level, req.mode]]);
        } finally { asking.delete(key); }
      })(), { name: "how he holds it", near: true });
    }
    // A retired rig can still have a socket, an attached gun and a live actor.
    // Drop its suspended work immediately. If others asked for the same hold,
    // continue on one of their rigs instead. drop() does not run finally.
    CBZ.forgetGunJobs = function (ch) {
      const a = gunJobs.get(ch);
      if (a) { a._gunJ.drop(); a._gunJ = null; gunJobs.delete(ch); }
      for (const [key, req] of asking) {
        const first = req.owners.keys().next().value;
        if (!req.owners.delete(ch) || ch !== first) continue;
        req.job.drop();
        if (req.owners.size && !READY.has(key)) queueHold(key, req);
        else asking.delete(key);
      }
    };
    function keepReady(key, prop, level, mode, C) {
      LIKE.set(idOf(prop) + "|" + level + "|" + (mode || ""), C); if (LIKE.size > 512) LIKE.clear();
      if (READY.size > 1024) READY.clear();
      READY.set(key, C);
    }
    function getReady(ch, prop, spec, hr, level, arms, mode) {
      const key = readyKey(ch, prop, hr) + "|" + level + (mode ? "|" + mode : "");
      let C = READY.get(key);
      if (C) return C;
      // the solve poses the arms; a seat-only caller gets them back
      const keep = arms ? null : [ch.parts.ra.quaternion.clone(), ch.parts.ra.position.z, ch.parts.ra.userData.low.rotation.clone(),
        ch.parts.la.quaternion.clone(), ch.parts.la.position.z, ch.parts.la.userData.low.rotation.clone()];
      C = solveReady(ch, prop, spec, null, level * PITCH_STEP, mode);
      if (keep) {
        ch.parts.ra.quaternion.copy(keep[0]); ch.parts.ra.position.z = keep[1]; ch.parts.ra.userData.low.rotation.copy(keep[2]);
        ch.parts.la.quaternion.copy(keep[3]); ch.parts.la.position.z = keep[4]; ch.parts.la.userData.low.rotation.copy(keep[5]);
      }
      keepReady(key, prop, level, mode, C);
      return C;
    }
    /* A SHOT. The finger goes onto the trigger with it and stays until he has left it
       alone a moment; and it goes back through his arms: the wrist tips and the elbow
       folds under a handgun, a long gun pushes the shoulder it is in. shotFrom: a
       flash or a tracer says who (opts.shooter), or leaves the last muzzle asked for. */
    const LET_GO = 650, KICK = 240, KICK_UP = 35, asked = { ch: null, id: "", x: 0, y: 0, z: 0 };
    const since = function (ch) { return ch._shotAt == null ? Infinity : (CBZ.now || 0) - ch._shotAt; };
    function trig(ch, h) { return h.fShot && since(ch) < LET_GO ? h.fShot : h.fPose; }
    function kickOf(ch) {
      const t = since(ch);
      if (!(t >= 0 && t < KICK)) return 0;
      if (t < KICK_UP) return ch._kick0 + (ch._kickBy - ch._kick0) * t / KICK_UP;
      const u = 1 - (t - KICK_UP) / (KICK - KICK_UP);
      return ch._kickBy * u * u;
    }
    function shot(ch, id) {
      if (!ch) return;
      const w = CBZ.weaponById && CBZ.weaponById(String(id || "").split("@")[0]);
      ch._kick0 = kickOf(ch); ch._kickBy = Math.min(1.1, 0.35 + 1.1 * (w && w.recoil != null ? w.recoil : 0.2)); ch._shotAt = CBZ.now || 0;
    }
    function muzzleAsked(actor, p) { asked.ch = actor && actor.char; asked.id = actor && actor._weaponPropId; asked.x = p.x; asked.y = p.y; asked.z = p.z; }
    function shotFrom(p, who) {
      if (who && who.char) { if (who.char !== CBZ.playerChar) shot(who.char, who._weaponPropId); }
      else if (asked.ch && p.x === asked.x && p.y === asked.y && p.z === asked.z) shot(asked.ch, asked.id);
      asked.ch = null;
    }
    // the pump after it (the player's own stroke, CBZ.gunReload.rackAt), and the hand on it goes along
    const PUMP_AT = 120, PUMP_TIME = 300, _puW = new THREE.Vector3(), _puD = new THREE.Vector3();
    function pump(ch, prop) {
      const node = prop.userData.pump;
      if (!node || ch === CBZ.playerChar || !CBZ.gunReload) return;
      const dz = CBZ.gunReload.rackAt((since(ch) - PUMP_AT) / PUMP_TIME);
      if (node.position.z !== prop.userData.pumpBaseZ + dz) node.position.z = prop.userData.pumpBaseZ + dz;
      if (!(dz > 1e-3)) return;
      prop.updateWorldMatrix(true, false);
      CBZ.charArmTo.crease(ch, "l", _puW);
      moveHand(ch, "l", _puW.sub(_puD.setFromMatrixPosition(prop.matrixWorld)).add(_puD.set(0, 0, dz).applyMatrix4(prop.matrixWorld)));
    }
    const _kQ = new THREE.Quaternion();
    // (after a hold is written: everything it moves is written whole again next time)
    function kick(ch, prop, hr, two) {
      const u = kickOf(ch), ra = ch.parts.ra, la = ch.parts.la;
      if (!(u > 0.01)) return;
      _kQ.setFromAxisAngle(_lvX, (two ? -0.045 : -0.02) * u);
      ra.quaternion.premultiply(_kQ); ra.position.z -= (two ? 0.030 : 0.018) * u;
      if (two) {
        la.quaternion.premultiply(_kQ); la.position.z -= 0.030 * u;
        ch.body.rotation.y -= 0.05 * u; bakeNeck(ch, (ch._bladeNeck || 0) + 0.05 * u);
        return;
      }
      ra.userData.low.rotation.x -= 0.17 * u;
      if (!socketIn(hr.parent, prop)) return;
      _sbH.compose(hr.position, hr.quaternion, hr.scale); _sbG.compose(prop.position, prop.quaternion, prop.scale);
      _sbA.copy(_sbH).invert().multiply(_sbS).multiply(_sbG);
      _sbM.copy(_sbS).multiply(_sbG).decompose(_sbP, _sbQ, _sbSc);
      hr.quaternion.premultiply(_kQ.setFromAxisAngle(_sbW.set(1, 0, 0).applyQuaternion(_sbQ), 0.14 * u));
      if (CBZ.human.wristLimit(hr.quaternion, _jq)) hr.quaternion.copy(_jq);
      heldByFist(hr, prop);
    }
    const _bq = new THREE.Quaternion(), _bv = new THREE.Vector3();
    /* THE GUN STAYS IN THE FIST BETWEEN TWO PITCH LEVELS. Two neighbouring
       levels are two separate solves, and the stock placement search can land
       them centimetres apart (the sniper and the M249 especially). Blending
       the fist and the gun independently parked the grip up to 8.6 cm out of
       the hand at every in-between aim (tools/gun-hold-check.mjs, aim-up /
       aim-down / npc between levels). The gun is carried by the blended fist
       instead, with the blend of the two levels' own fist->gun holds (each
       level's is a real hold; they differ by the grip frame's tilt budget),
       and the wrist then finishes the aim: fist and gun turn together about
       the wrist onto the blended barrel line, a few degrees at most. */
    const _sbA = new THREE.Matrix4(), _sbB = new THREE.Matrix4(), _sbH = new THREE.Matrix4();
    const _sbS = new THREE.Matrix4(), _sbG = new THREE.Matrix4(), _sbM = new THREE.Matrix4();
    const _sbP = new THREE.Vector3(), _sbPB = new THREE.Vector3(), _sbSc = new THREE.Vector3(), _sbOne = new THREE.Vector3(1, 1, 1);
    const _sbQ = new THREE.Quaternion(), _sbQB = new THREE.Quaternion(), _sbQL = new THREE.Quaternion();
    const _sbW = new THREE.Vector3(), _sbD = new THREE.Vector3(), _rq = new THREE.Quaternion(), _fv = new THREE.Vector3(), _fl = new THREE.Vector3();
    function relOf(C, hr, prop, out) {
      _sbH.compose(C.hrP, C.hrQ, hr.scale);
      _sbG.compose(C.gP, C.gQ, prop.scale);
      return out.copy(_sbH).invert().multiply(_sbS).multiply(_sbG);
    }
    // (not "carry": the named carries further down took that name on 11 October, this one was never called again, and
    //  the gun stood up to 8.6 cm out of the hand between two levels once more)
    function heldByFist(hr, prop) {
      // the gun where the fist (at its current local transform) holds it: rel in _sbA
      _sbH.compose(hr.position, hr.quaternion, hr.scale);
      _sbG.copy(_sbS).invert().multiply(_sbH).multiply(_sbA);
      _sbG.decompose(_sbP, _sbQ, _sbSc);
      prop.position.copy(_sbP);
      prop.quaternion.copy(_sbQ);
    }
    // the socket chain (prop.parent up to the hand's own parent) in the elbow frame, in _sbS
    function socketIn(low, prop) {
      _sbS.identity();
      let o = prop.parent;
      for (; o && o !== low; o = o.parent) { o.updateMatrix(); _sbS.premultiply(o.matrix); }
      return o === low;
    }
    function seatBlended(ch, hr, prop, A, B, k, trim) {
      const low = hr.parent;
      let o;
      if (!socketIn(low, prop)) return;
      relOf(A, hr, prop, _sbA).decompose(_sbP, _sbQ, _sbSc);
      relOf(B, hr, prop, _sbB).decompose(_sbPB, _sbQB, _sbSc);
      /* (about the GRIP, which is in the fist in both of them: about the gun's own middle, two holds turned against
         each other let the grip out of the hand half way, up to eight centimetres) */
      const z = specOf(prop) && specOf(prop)._z, v = z ? _fv.copy(z.fc).multiplyScalar(_sbSc.x) : _fv.set(0, 0, 0);
      _sbP.add(_fl.copy(v).applyQuaternion(_sbQ)).lerp(_sbPB.add(_fl.copy(v).applyQuaternion(_sbQB)), k); _sbQ.slerp(_sbQB, k); _sbP.sub(_fl.copy(v).applyQuaternion(_sbQ));
      _sbA.compose(_sbP, _sbQ, _sbOne);
      heldByFist(hr, prop);
      if (!trim || !A.dirB || !B.dirB || !ch.body) return;
      // the elbow frame in the body frame (rotation only: the arm is rigid)
      _sbM.identity();
      for (o = low; o && o !== ch.body; o = o.parent) { o.updateMatrix(); _sbM.premultiply(o.matrix); }
      if (o !== ch.body) return;
      _sbM.decompose(_sbP, _sbQL, _sbSc);
      _sbQL.invert();                                            // body -> elbow frame
      _sbW.copy(A.dirB).lerp(B.dirB, k).normalize().applyQuaternion(_sbQL);   // wanted barrel, elbow frame
      // the barrel as it sits now, elbow frame: socket chain x gun, -Z
      _sbG.copy(_sbS).multiply(_sbH.compose(prop.position, prop.quaternion, prop.scale));
      _sbG.decompose(_sbP, _sbQ, _sbSc);
      _sbD.set(0, 0, -1).applyQuaternion(_sbQ);
      _sbQ.setFromUnitVectors(_sbD, _sbW);
      hr.quaternion.premultiply(_sbQ);
      heldByFist(hr, prop);
      /* A wrist gives so much, and what is asked beyond it is not drawn (character.js holds every joint to its range as
         it makes its matrix): the gun followed a fist that was not there. The fist is asked where it really is; the gun
         stays on the aim, and its grip comes back into it, a little across the fingers. */
      if (z) {
        hr.updateMatrix(); _fv.copy(z.fH).applyMatrix4(hr.matrix);          // the fist's middle, elbow frame
        _sbG.copy(_sbS).invert(); _fv.applyMatrix4(_sbG);
        prop.position.copy(_fv).sub(_fl.copy(z.fc).multiply(prop.scale).applyQuaternion(prop.quaternion));
      }
    }
    /* A MAN LYING DOWN HOLDS THE SAME GUN THE SAME WAY, ROUND HIS SHOULDERS. Every
       hold is solved on the chest, for an upright one: laid on the ground with
       it, the barrel pointed 81 degrees into the earth, the gun was 60 cm under
       it and his hands 40, and the turn of the blade had become a roll. So, by
       how far down his chest is (lieK), the blade goes about his front, which
       now points at the ground, and both shoulders turn by what the barrel is
       off the line: along the ground, or at his mark (ch._lieAim, a slope,
       actorAimAt's). The player's own lying hold is systems/gunhands.js. */
    const LIE_UP = 0.06;
    function lieK(ch) {
      if (!(ch.pronePose || ch._proneB > 0.02) || ch === CBZ.playerChar) return 0;
      return Math.max(0, Math.min(1, ((ch.body.rotation.x || 0) - 0.1) / 1));
    }
    const _lvB = new THREE.Vector3(), _lvW = new THREE.Vector3(), _lvQ = new THREE.Quaternion(), _lvX = new THREE.Vector3(1, 0, 0);
    // how high over the ground an arm's elbow is
    function elbowUp(arm, floor) {
      _lvB.copy(arm.userData.low.position).multiply(arm.scale).applyQuaternion(arm.quaternion).add(arm.position).applyMatrix4(arm.parent.matrixWorld);
      return _lvB.y - floor;
    }
    const ELBOW_R = 0.055;
    function levelGun(ch, prop, k, two) {
      const ra = ch.parts.ra, la = ch.parts.la, body = ch.body;
      prop.updateWorldMatrix(true, false);
      const g = ch.group.matrixWorld.elements, l = Math.hypot(g[8], g[10]) || 1, floor = g[13];
      const fx = g[8] / l, fz = g[10] / l, up = ch._lieAim != null ? ch._lieAim : LIE_UP;
      const turn = function () {
        _lvB.set(0, 0, -1).applyQuaternion(prop.getWorldQuaternion(_lvQ));
        _lvW.set(fx, up, fz);
        ra.parent.getWorldQuaternion(_lvQ).invert();
        _lvB.applyQuaternion(_lvQ); _lvW.applyQuaternion(_lvQ);
        let a = Math.atan2(_lvW.z, _lvW.y) - Math.atan2(_lvB.z, _lvB.y);
        if (a > Math.PI) a -= Math.PI * 2; else if (a < -Math.PI) a += Math.PI * 2;
        _lvQ.setFromAxisAngle(_lvX, a * k);
        ra.quaternion.premultiply(_lvQ); if (two) la.quaternion.premultiply(_lvQ);
      };
      turn();
      /* HE IS PROPPED ON HIS ELBOWS: flat, the elbow under the gun was 11 cm down
         in the ground. The chest comes up off it by what the lower one lacks, and
         the gun is levelled for that. */
      const lack = ELBOW_R - Math.min(elbowUp(ra, floor), two ? elbowUp(la, floor) : 1);
      if (lack > 0 && !ch._lieFlat) {                          // (_lieFlat: the man you look out of. Higher up he saw less of his own gun)
        const b = body.matrixWorld.elements;
        _lvB.copy(ra.position).applyMatrix4(body.matrixWorld);
        const reach = Math.hypot(_lvB.x - b[12], _lvB.z - b[14]);
        body.rotation.x -= Math.min(0.35, lack / Math.max(0.2, reach)) * k;
        prop.updateWorldMatrix(true, false);
        turn();
      }
      // his eyes along the barrel, not on the ground under it
      if (ch.neck) ch.neck.rotation.x += (0.08 - up - body.rotation.x - ch.neck.rotation.x) * k;
    }
    // write a solved ready pose (B, t: blended toward a neighbouring pitch level)
    function applyReady(ch, prop, A, B, t, arms) {
      const hr = handOf(ch, 1), ra = ch.parts.ra, la = ch.parts.la;
      const k = B && t > 0 ? t : 0;
      if (ch.setHandPose) ch.setHandPose("r", trig(ch, A));
      hr.quaternion.copy(A.hrQ); if (k) hr.quaternion.slerp(B.hrQ, k);
      hr.position.copy(A.hrP); if (k) hr.position.lerp(B.hrP, k);
      prop.quaternion.copy(A.gQ); if (k) prop.quaternion.slerp(B.gQ, k);
      prop.position.copy(A.gP); if (k) prop.position.lerp(B.gP, k);
      last.fireBend = A.fireBend + ((B ? B.fireBend : A.fireBend) - A.fireBend) * k;
      if (!arms) { if (k) seatBlended(ch, hr, prop, A, B, k, false); return; }
      ra.quaternion.copy(A.raQ); if (k) ra.quaternion.slerp(B.raQ, k);
      ra.position.z = A.raZ + ((B ? B.raZ : A.raZ) - A.raZ) * k;
      _bv.copy(A.raL); if (k) _bv.lerp(B.raL, k);
      ra.userData.low.rotation.set(_bv.x, _bv.y, _bv.z);
      if (k && elbowTurned(A, B)) fistBetween(ch, prop, hr, A, B, k);
      if (A.hasSupport && (!k || B.hasSupport)) {
        la.quaternion.copy(A.laQ); if (k) la.quaternion.slerp(B.laQ, k);
        la.position.z = A.laZ + ((B ? B.laZ : A.laZ) - A.laZ) * k;
        _bv.copy(A.laL); if (k) _bv.lerp(B.laL, k);
        la.userData.low.rotation.set(_bv.x, _bv.y, _bv.z);
        const hl = handOf(ch, -1);
        if (ch.setHandPose) ch.setHandPose("l", A.sPose);
        hl.quaternion.copy(A.hlQ); if (k) hl.quaternion.slerp(B.hlQ, k);
        hl.position.copy(A.hlP); if (k) hl.position.lerp(B.hlP, k);
        last.supBend = A.supBend; last.supGap = A.supGap; last.slide = A.slide;
      } else if (ch.setHandPose && !(CBZ.riotShield && CBZ.riotShield.held(ch))) ch.setHandPose("l", "relaxed");     // one-handed: the off hand is free
      // the solve's body yaw is part of the answer (0 for a pistol): a gait's
      // counter-rotation left in would turn the chest under solved arms
      // (lying, the turn that is about his spine standing is about his front: see lieK)
      const blade = (A.blade || 0) + ((B ? B.blade || 0 : A.blade || 0) - (A.blade || 0)) * k, d = lieK(ch);
      ch.body.rotation.y = -blade * (1 - d);
      bakeNeck(ch, blade * BLADE_NECK);
      weldTo(ch, (A.weld + ((B ? B.weld : A.weld) - A.weld) * k) * (1 - d), (A.look + ((B ? B.look : A.look) - A.look) * k) * (1 - d));
      // (after the arms: the barrel trim reads the elbow's frame in the body)
      if (k) seatBlended(ch, hr, prop, A, B, k, true);
      if (d > 0) { ch.body.rotation.z += (blade - ch.body.rotation.z) * d; levelGun(ch, prop, d, A.hasSupport && (!k || B.hasSupport)); }
      kick(ch, prop, hr, A.hasSupport);
      if (A.hasSupport) pump(ch, prop);
      else if (ch._rsh) CBZ.riotShield.again(ch);              // (the trunk has just been turned under his other arm)
    }
    /* TWO LEVELS, TWO ELBOWS. The AK at 29 and at 31 degrees up are two good holds of the same grip with the firing
       elbow in two places; an arm half way between two such arms ends nowhere near either fist, and the rifle went 19 cm
       aside and back while the aim moved one degree. Where the elbow turns over, the fist goes straight from the one
       hold to the other and the arm is solved to it. */
    function elbowTurned(A, B) { return !!(A.fB && B.fB) && Math.abs(A.raQ.dot(B.raQ)) < 0.985; }
    const _fw = new THREE.Vector3(), _fq = new THREE.Quaternion(), _fb = new THREE.Quaternion();
    function fistBetween(ch, prop, hr, A, B, k) {
      if (!CBZ.charArmTo || !CBZ.charArmTo.wrist) return;
      ch.body.updateWorldMatrix(true, false);
      ch.body.localToWorld(_fw.copy(A.wB).lerp(B.wB, k)); _fq.copy(A.hB).slerp(B.hB, k).premultiply(ch.body.getWorldQuaternion(_fb));
      _fl.copy(A.fB).multiplyScalar(1 - k).addScaledVector(B.fB, k); if (_fl.lengthSq() < 0.02) _fl.copy(k < 0.5 ? A.fB : B.fB);
      CBZ.charArmTo.wrist(ch, _fw, "r", _fl.normalize().applyQuaternion(_fb), 1, true);      // (the elbow goes over from the one place to the other)
      hr.quaternion.copy(hr.parent.getWorldQuaternion(_fb)).invert().multiply(_fq);
    }
    function readyOk(ch, prop) {
      return !!(specOf(prop) && handOf(ch, 1) && prop.parent && ch.parts && ch.parts.ra && ch.parts.la && ch.body &&
        CBZ.charArmTo && CBZ.charArmTo.wrist);
    }
    function ready(ch, prop, arms, pitched) {
      if (!readyOk(ch, prop)) return false;
      const hr = handOf(ch, 1);
      let C = prop.userData._ready;
      const vid = wornId(ch);
      if (!C || prop.userData._readyCh !== ch || C.s !== hr.userData.fit.s || prop.userData._readyVol !== vid) {
        // The answer depends on the body's arm geometry and the gun, not on
        // who the body is: every cop of one build with one pistol shares it,
        // so a squad spawning at once solves once.
        C = holdFor(ch, prop, specOf(prop), hr, 0, arms, undefined, C && prop.userData._readyCh === ch ? C : null);
        if (!standIn) {
          prop.userData._readyVol = vid;
          prop.userData._ready = C;
          prop.userData._readyCh = ch;
          if (prop.userData._readyLv) prop.userData._readyLv.clear();
        }
      }
      // The pitched path needs the base cache and lifetime, but applies
      // its own complete arm, hand, weapon and head pose below.
      if (!pitched) applyReady(ch, prop, C, null, 0, arms);
      // a rifle at the shoulder: the legs walk soft and level under it
      // (entities/gait.js reads this; it lapses 0.3 s after the last aim)
      if (arms) { ch._aimHold = 0.3; if (ch._rsh) ch._rsh.gunT = ch._rsh.t; }
      return true;
    }
    /* The ready pose PITCHED onto a target above or below (city/combat.js NPC
       aim elevation; negative = barrel up, its old rotation.x convention).
       Each pitch level is its own full solve — a long gun pivots in the
       shoulder pocket, a pistol's arms swing from the shoulders, the elbows
       stay out of the chest, the off hand re-lands — cached like the level
       pose and blended between neighbouring levels, so a tracking NPC's
       hands never leave the gun. */
    /* the player's LOW READY with a long gun: both hands on it (LOW above),
       solved once per body + gun like the NPC ready pose and copied */
    function lowReady(ch, prop) {
      if (!readyOk(ch, prop)) return false;
      const hr = handOf(ch, 1);
      let C = prop.userData._low;
      const vid = wornId(ch);
      const mode = ch.crouch ? "lowc" : "low";
      if (!C || prop.userData._lowCh !== ch || C.s !== hr.userData.fit.s || prop.userData._lowVol !== vid || prop.userData._lowMode !== mode) {
        C = holdFor(ch, prop, specOf(prop), hr, 0, true, mode, C && prop.userData._lowCh === ch && prop.userData._lowMode === mode ? C : null);
        if (!standIn) { prop.userData._lowVol = vid; prop.userData._lowMode = mode; prop.userData._low = C; prop.userData._lowCh = ch; }
      }
      const d = lieK(ch);                                      // (as carry: lying there is one hold)
      if (d > 0) ch._lieAim = null;
      applyReady(ch, prop, C, d > 0 ? getReady(ch, prop, specOf(prop), hr, 0, true) : null, d, true);
      return !!C.hasSupport;
    }
    /* carry(ch, prop, mode): any of the named carries ("low" / "high" /
       "patrol"; a crouched low ready is "lowc"), solved once per body + gun +
       mode and copied like the ready pose. False when this gun or body can't
       be held that way (the caller keeps its own arms). */
    function carry(ch, prop, mode) {
      if (!CARRY_MODES[mode] || !readyOk(ch, prop)) return false;
      const hr = handOf(ch, 1);
      const vid = wornId(ch);
      const M = prop.userData._carry || (prop.userData._carry = {});
      let C = M[mode];
      if (!C || M._ch !== ch || C.s !== hr.userData.fit.s || M._vol !== vid) {
        C = holdFor(ch, prop, specOf(prop), hr, 0, true, mode, C && M._ch === ch ? C : null);
        if (!standIn) {
          if (M._ch !== ch || M._vol !== vid) for (const k in M) if (k[0] !== "_") delete M[k];
          M._ch = ch; M._vol = vid; M[mode] = C;
        }
      }
      // (lying there is one hold, the aimed one: a muzzle dropped 37 degrees is in the ground)
      const d = lieK(ch);
      applyReady(ch, prop, C, d > 0 ? getReady(ch, prop, specOf(prop), hr, 0, true) : null, d, true);
      return !!C.hasSupport;
    }
    /* free(ch, prop, gripW, gunQ): BOTH HANDS ON THE GUN, WHEREVER IT IS. Every
       other hold keeps the stock in the shoulder; a man fighting with his rifle
       (entities/riflefight.js) swings it, so the caller says where the grip is
       and which way the gun lies (world) and the arms are solved to it, afresh
       every frame. Returns the metres the off hand is short of the handguard. */
    const _frO = new THREE.Vector3(), _frC = new THREE.Vector3();
    function free(ch, prop, gripW, gunQ) {
      if (!readyOk(ch, prop)) return null;
      const spec = specOf(prop), hr = handOf(ch, 1), fit = hr.userData.fit, ra = ch.parts.ra, la = ch.parts.la;
      const z = sized(spec, fit.s / (prop.scale.x || 1));
      if (CBZ.charArmTo.rest) { CBZ.charArmTo.rest(ch, "r", 0.03); CBZ.charArmTo.rest(ch, "l", 0.03); }
      ra.quaternion.identity(); la.quaternion.identity();
      ra.userData.low.rotation.set(-0.6, 0, 0); la.userData.low.rotation.set(-0.6, 0, 0);
      ch.body.updateWorldMatrix(true, false);
      prop.parent.updateWorldMatrix(true, false);
      _s.setFromMatrixScale(prop.parent.matrixWorld);
      const ps = (prop.scale.x || 1) * _s.x;
      _frC.copy(gripW);
      _frO.copy(z.fc).multiplyScalar(ps).applyQuaternion(gunQ); _frO.subVectors(_frC, _frO);
      if (ch.setHandPose) ch.setHandPose("r", trig(ch, z));
      _gq.copy(gunQ); _hq.copy(_gq).multiply(z.fQ);
      armUnder(ch, hr, "r", _frC, z.fH, 3, 1);
      seatProp(prop, _frO, gunQ);
      fire(ch, prop, true, 0);
      return supportLand(ch, prop, 1, 0.04, 3, null);
    }
    /* hipHold: his hand on the gun as it lies in the holster (dutykit.js seat():
       where, in his body's own frame). The off arm is not touched. */
    const _hhQ = new THREE.Quaternion();
    function hipHold(ch, prop, seat) {
      if (!readyOk(ch, prop)) return false;
      const spec = specOf(prop), hr = handOf(ch, 1), fit = hr.userData.fit, ra = ch.parts.ra, z = sized(spec, fit.s / (prop.scale.x || 1));
      if (CBZ.charArmTo.rest) CBZ.charArmTo.rest(ch, "r", 0);
      ra.quaternion.identity(); ra.userData.low.rotation.set(-0.9, 0, 0);
      ch.body.updateWorldMatrix(true, false); prop.parent.updateWorldMatrix(true, false);
      _hhQ.copy(ch.body.getWorldQuaternion(_rwq)).multiply(seat.q);
      ch.body.localToWorld(_frO.copy(seat.p));
      _s.setFromMatrixScale(prop.parent.matrixWorld);
      _frC.copy(z.fc).multiplyScalar((prop.scale.x || 1) * _s.x).applyQuaternion(_hhQ).add(_frO);
      if (ch.setHandPose) ch.setHandPose("r", z.fPose);
      _gq.copy(_hhQ); _hq.copy(_gq).multiply(z.fQ);
      armUnder(ch, hr, "r", _frC, z.fH, 3, 1);
      seatProp(prop, _frO, _hhQ);
      fire(ch, prop, true, 0);
      return true;
    }
    /* chest: the off hand flat on his breastbone, fingers across it. It is where a taught hand waits while the other
       one goes to the hip: out of the muzzle's way, and next to where the gun is coming. */
    const _chF = new THREE.Vector3(), _chB = new THREE.Vector3(), _chX = new THREE.Vector3(), _chM = new THREE.Matrix4(), _chH = new THREE.Vector3();
    function frontAt(ch, x, y) { const z = ch.torsoFrontZ ? ch.torsoFrontZ(x, y) : 0.2; return Number.isFinite(z) ? z : 0.2; }
    function chest(ch) {
      const hl = handOf(ch, -1), la = ch.parts && ch.parts.la; if (!hl || !la || !CBZ.charArmTo || !CBZ.charArmTo.wrist) return false;
      const y = la.position.y - 0.30, x = 0.15;
      if (CBZ.charArmTo.rest) CBZ.charArmTo.rest(ch, "l", 0);
      la.quaternion.identity(); la.userData.low.rotation.set(-1.7, 0, 0);
      ch.body.updateWorldMatrix(true, false); ch.body.getWorldQuaternion(_rwq);
      _chF.set(-0.90, 0.42, -0.10).normalize().negate(); _chB.set(0.05, 0, 1); _chB.addScaledVector(_chF, -_chB.dot(_chF)).normalize(); _chX.crossVectors(_chB, _chF);
      _hq.setFromRotationMatrix(_chM.makeBasis(_chX, _chB, _chF)).premultiply(_rwq);
      if (ch.setHandPose) ch.setHandPose("l", "press");
      ch.body.localToWorld(_cw.set(x, y, frontAt(ch, x, y) + 0.085));
      armUnder(ch, hl, "l", _cw, _chH, 3, 1);
      wear(ch, hl, "l");
      return true;
    }
    // where the gun is in the fist (world), and how it lies
    function gripAt(ch, prop, P, Q) {
      const z = sized(specOf(prop), handOf(ch, 1).userData.fit.s / (prop.scale.x || 1));
      prop.updateWorldMatrix(true, false); prop.getWorldQuaternion(Q); return prop.localToWorld(P.copy(z.fc));
    }
    /* tuck: the place in front of the breastbone a drawn pistol passes, between the holster and the eye; there the hands
       meet. (one that only comes out low passes lower) */
    const _tkL = new THREE.Vector3(), _tkR = new THREE.Quaternion();
    function tuckAt(ch, end, P, Q) {
      const sh = ch.parts.la.position.y; ch.body.updateWorldMatrix(true, false);
      const y = Math.max(sh - 0.44, Math.min(sh - 0.27, ch.body.worldToLocal(_tkL.copy(end)).y));
      const dip = 0.12 + (sh - 0.27 - y) * 2.2; ch.body.getWorldQuaternion(Q).multiply(_tkR.set(0, Math.cos(dip / 2), Math.sin(dip / 2), 0));         // (half round: a gun looks down its own -z. And the muzzle hangs)
      return ch.body.localToWorld(P.set(-0.05, y, frontAt(ch, 0, y) + 0.34));
    }
    /* poled: both hands on the gun at gripW, lying gunQ, and the ELBOWS where he has them: ER, EL, points in the shoulders'
       own frame the elbows are drawn to. (free() lets the hand find the elbow; on a gun this close to the chest it
       found it on the wrong side of the body.) */
    const _peS = new THREE.Vector3(), _peW = new THREE.Vector3(), _peD = new THREE.Vector3(), _peE = new THREE.Vector3(), _peX = new THREE.Vector3(), _peY = new THREE.Vector3(), _peZ = new THREE.Vector3(), _peM = new THREE.Matrix4(), _peC = new THREE.Vector3(), _peQ = new THREE.Quaternion();
    function poledArm(ch, hand, arm, cw, h, E) {
      const low = hand.parent, part = arm === "l" ? ch.parts.la : ch.parts.ra, l1 = -low.position.y, l2 = -hand.userData.fit.wristY;
      part.parent.updateWorldMatrix(true, false); _s.setFromMatrixScale(part.parent.matrixWorld); _peS.copy(part.position); _peQ.copy(_hq);
      for (let i = 0; i < 3; i++) {
        _peW.copy(h).multiplyScalar(hand.userData.fit.s * _s.x).applyQuaternion(_hq); _peW.subVectors(cw, _peW); part.parent.worldToLocal(_peW);
        _peD.subVectors(_peW, _peS); const d0 = _peD.length() || 1e-4, d = Math.max(Math.abs(l1 - l2) + 0.04, Math.min((l1 + l2) * 0.995, d0)); _peD.multiplyScalar(1 / d0); _peW.copy(_peS).addScaledVector(_peD, d);
        const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), b = Math.sqrt(Math.max(0, l1 * l1 - a * a));
        _peE.subVectors(E, _peS); _peE.addScaledVector(_peD, -_peE.dot(_peD)); if (_peE.lengthSq() < 1e-6) _peE.set(0, -1, 0).addScaledVector(_peD, _peD.y); _peE.normalize();
        _peC.copy(_peS).addScaledVector(_peD, a).addScaledVector(_peE, b);                                      // the elbow
        _peY.subVectors(_peS, _peC).normalize(); _peZ.subVectors(_peW, _peC); const l = _peZ.length() || 1, c = -_peZ.dot(_peY) / l; _peZ.addScaledVector(_peY, -_peZ.dot(_peY)); if (_peZ.lengthSq() < 1e-8) _peZ.set(0, 0, 1); _peZ.normalize();
        part.quaternion.setFromRotationMatrix(_peM.makeBasis(_peX.crossVectors(_peY, _peZ), _peY, _peZ)); low.rotation.set(-Math.acos(Math.max(-1, Math.min(1, c))), 0, 0);
        low.updateWorldMatrix(true, false); _hq.copy(_peQ); inRange(low);
      }
      wear(ch, hand, arm); hand.updateMatrixWorld(true);
    }
    function poled(ch, prop, gripW, gunQ, ER, EL) {
      if (!readyOk(ch, prop)) return false;
      const spec = specOf(prop), hr = handOf(ch, 1), hl = handOf(ch, -1), z = sized(spec, hr.userData.fit.s / (prop.scale.x || 1));
      if (!hl || !spec.sup) return false;
      if (ch.setHandPose) ch.setHandPose("r", trig(ch, z));
      _hq.copy(gunQ).multiply(z.fQ); poledArm(ch, hr, "r", gripW, z.fH, ER);
      prop.parent.updateWorldMatrix(true, false); _gq.copy(_hq).multiply(_jq.copy(z.fQ).invert());               // (as far as the wrist goes)
      _s.setFromMatrixScale(prop.parent.matrixWorld); hr.localToWorld(_frC.copy(z.fH));
      _frO.copy(z.fc).multiplyScalar((prop.scale.x || 1) * _s.x).applyQuaternion(_gq); _frO.subVectors(_frC, _frO); seatProp(prop, _frO, _gq);
      const y = sized(spec, hl.userData.fit.s / (prop.scale.x || 1)); if (ch.setHandPose) ch.setHandPose("l", y.sPose);
      prop.updateWorldMatrix(true, false); prop.getWorldQuaternion(_gq); supportTarget(spec, y, prop, 0, _cw);
      _hq.copy(_gq).multiply(y.sQ); poledArm(ch, hl, "l", _cw, y.sH, EL);
      last.supGap = hl.localToWorld(_gcw.copy(y.sH)).distanceTo(_cw);
      return true;
    }
    // both hands on a handgun, as he was taught to
    const paired = (prop) => { const sp = prop && prop.userData.drilled && specOf(prop); return !!(sp && sp.sup) && !isLong(prop); };
    // is this a long gun (a stock to shoulder), in the body's own units
    function isLong(prop) { return stockZ(prop) * (prop.scale.x || 1) > 0.26; }
    // rawBlend: blend the two neighbouring levels as they are (the player's
    // pass, systems/gunhands.js, stands its gun off the body itself every
    // frame); otherwise a pair that would blend through the body is split
    function pitchNpc(ch, prop, pitch, rawBlend) {
      const pitched = Math.abs(pitch) > 1e-4;
      if (!ready(ch, prop, true, pitched)) return false;
      if (!pitched) return true;
      const hr = handOf(ch, 1), spec = specOf(prop);
      const p = Math.max(-0.75, Math.min(0.75, pitch)) / PITCH_STEP;
      // this prop's own level table first: a tracking NPC looks its levels up
      // every frame, and the shared key is a string
      const L = prop.userData._readyLv || (prop.userData._readyLv = new Map());
      if (p === Math.floor(p)) { applyReady(ch, prop, levelOf(ch, prop, spec, hr, L, p), null, 0, true); return true; }
      if (rawBlend) _br.set(Math.floor(p), Math.floor(p) + 1);
      else bracket(ch, prop, spec, hr, L, p);
      const a = _br.x, b = _br.y, t = (p - a) / (b - a);
      const A = levelOf(ch, prop, spec, hr, L, a);
      const B = t > 1e-3 ? levelOf(ch, prop, spec, hr, L, b) : null;
      applyReady(ch, prop, A, B, t, true);
      return true;
    }
    /* BETWEEN TWO LEVELS THE GUN MUST STAY OUT OF THE KIT. Each level is
       solved clear of the body as worn, but the blend of two clear holds is
       not always clear: the arms' joints and the fist are slerped, the gun
       rides the blended fist, and on the way the stock can pass through the
       edge of a plate carrier (a woman's sniper butt 1.2-2.3 cm inside hers
       between two up-levels with the SAME placement, gun-hold-check npc-up).
       So the first time an aim blends across a pair of levels, the blend is
       sampled against the body as worn; if it touches, the pair is SPLIT: the
       midpoint pitch gets its own exact solve and each half is checked the
       same way (down to an eighth of a level). Every blend then runs between
       two real holds close enough not to cut the body. Per prop, once per
       pair: no per-frame cost beyond a lookup. */
    const PAIR_N = 6, SPLIT_MAX = 3;
    function blendWorst(ch, prop, A, B) {
      let worst = 0;
      for (let i = 1; i < PAIR_N; i++) {
        applyReady(ch, prop, A, B, i / PAIR_N, true);
        worst = Math.max(worst, gunInBody(ch, prop));
      }
      return worst;
    }
    function levelOf(ch, prop, spec, hr, L, lv) {
      let C = L.get(lv); standIn = false;
      if (!C) { C = holdFor(ch, prop, spec, hr, lv, true); if (!standIn) L.set(lv, C); }
      return C;
    }
    // the midpoint of a split: the neighbours' own placement, halfway, solved
    // exactly at its pitch (arms put back after: this is a lookup, not a pose).
    // Null when that is not as good a hold as its neighbours (the support
    // hand walked back, a wrist past the cap, the gun or an arm in the body):
    // a worse hold in the middle of a sweep is a jump, not a fix.
    function splitLevel(ch, prop, spec, L, a, b) {
      const m = (a + b) / 2;
      let C = L.get(m);
      if (C !== undefined) return C;
      const A = L.get(a), B = L.get(b), mix = (k) => ((A[k] || 0) + (B[k] || 0)) / 2;
      const ra = ch.parts.ra, la = ch.parts.la;
      const keep = [ra.quaternion.clone(), ra.position.z, ra.userData.low.rotation.clone(), la.quaternion.clone(), la.position.z, la.userData.low.rotation.clone(),
        ra.userData._armRestZ, la.userData._armRestZ, Object.assign({}, last)];
      C = solveReady(ch, prop, spec, null, m * PITCH_STEP, undefined, { inb: mix("inb"), fwd: mix("fwd"), prot: mix("prot"), lift: mix("lift") });
      const pen = Math.max(gunInBody(ch, prop), CBZ.charArmTo.armPen ? Math.max(C.hasSupport ? CBZ.charArmTo.armPen(ch, "l") : 0, CBZ.charArmTo.armPen(ch, "r")) : 0);
      ra.quaternion.copy(keep[0]); ra.position.z = keep[1]; ra.userData.low.rotation.copy(keep[2]);
      la.quaternion.copy(keep[3]); la.position.z = keep[4]; la.userData.low.rotation.copy(keep[5]);
      ra.userData._armRestZ = keep[6]; la.userData._armRestZ = keep[7]; Object.assign(last, keep[8]);
      const good = pen < 0.003 && C.hasSupport === A.hasSupport && C.fireBend <= Math.max(A.fireBend, B.fireBend, PAST) + 0.02 &&
        (!C.hasSupport || (C.supGap < 0.02 && C.slide <= Math.max(A.slide || 0, B.slide || 0) + 0.05));
      L.set(m, good ? C : null);
      return good ? C : null;
    }
    // the bracket [a, b] of blendable levels round p (b - a = 1, 1/2, 1/4...)
    function bracket(ch, prop, spec, hr, L, p) {
      let a = Math.floor(p), b = a + 1;
      for (let depth = 0; ; depth++) {
        const key = "pair" + a + ":" + b;
        let st = L.get(key);
        if (st === undefined) {
          // (its two levels, and the question whether the way between them is clear, wait for a frame of their own)
          const A = levelOf(ch, prop, spec, hr, L, a); if (standIn) return _br.set(a, b);
          const B = levelOf(ch, prop, spec, hr, L, b); if (standIn) return _br.set(a, b);
          const w = depth >= SPLIT_MAX ? 0 : blendWorst(ch, prop, A, B);
          if (w >= 0.006 && L.get((a + b) / 2) === undefined && !maySolve(ch)) return _br.set(a, b);
          // 1 = blend it; 2 = split it (only if the midpoint is a good hold)
          st = w < 0.006 || !splitLevel(ch, prop, spec, L, a, b) ? 1 : 2;
          L.set(key, st);
        }
        if (st === 1) return _br.set(a, b);
        const m = (a + b) / 2;
        if (p < m) b = m; else a = m;
      }
    }
    const _br = new THREE.Vector2();
    /* ---- THE SUPPORT HAND: to the gun ---------------------------------------
       slide 0..1 walks a handguard grip back toward the firing grip (the
       honest fallback when the handguard is out of the arm's reach). The
       frame and the arm are solved against each other a few rounds: the hand
       rolls toward the forearm, the forearm is led in along the hand. Returns
       the metres between the hand's grip centre and the grip. */
    const _cw = new THREE.Vector3(), _gcw = new THREE.Vector3();
    function supportTarget(spec, z, prop, slide, out) {
      out.copy(z.sc);
      // a pump gun's support hand is ON the pump: it rides the rack
      if (prop.userData._pumpDz) out.z += prop.userData._pumpDz;
      // back ALONG THE BORE LINE, under the gun, to just ahead of the firing
      // hand — the hand stays on the weapon's underside the whole way
      // (a foregrip out of reach: the hand takes the tube behind it the same way)
      if (slide > 0) out.z += (Math.max(out.z, z.fc.z - 0.11 * spec._k) - out.z) * slide;
      return prop.localToWorld(out);
    }
    function support(ch, prop, blend, slide, rounds, floorY) {
      const spec = specOf(prop), hand = handOf(ch, -1);
      if (!spec || !spec.sup || !hand || !CBZ.charArmTo || !CBZ.charArmTo.wrist) return null;
      const z = sized(spec, hand.userData.fit.s / (prop.scale.x || 1));
      if (ch.setHandPose) ch.setHandPose("l", z.sPose);
      prop.updateWorldMatrix(true, false);
      prop.getWorldQuaternion(_gq);
      supportTarget(spec, z, prop, slide || 0, _cw);
      if (floorY != null && _cw.y < floorY) _cw.y = floorY;
      _hq.copy(_gq).multiply(z.sQ);
      last.supBend = armUnder(ch, hand, "l", _cw, z.sH, rounds || 3, blend);
      wear(ch, hand, "l");
      hand.updateMatrixWorld(true);
      last.supGap = hand.localToWorld(_gcw.copy(z.sH)).distanceTo(_cw);
      return last.supGap;
    }
    /* THE SHOULDER STAYS IN ITS SOCKET. character.js's arm solve reaches
       past the arm's length by sliding the whole shoulder pivot forward
       (scapular protraction, capped at 0.24 rig = 17 cm), so a support hand
       sent to a handguard out of reach got there by pulling the arm out of
       the torso: 13-17 cm on a presented shotgun (the owner: "arm is getting
       disconnected from the body"). A real shoulder gives ~4 cm. The wrist
       target is held within the arm's length plus PROTRACT_MAX of the
       shoulder at rest; past that the hand falls short of the grip, and the
       callers' supportLand walks the grip back along the handguard toward
       the receiver until the arm lands it — the hand on the gun, the
       shoulder in the body. */
    const PROTRACT_MAX = 0.06;                 // rig units (~4 cm)
    const SUPPORT_REACH = 0.95;
    const _rsS = new THREE.Vector3(), _rsD = new THREE.Vector3();
    function inReach(ch, w) {
      const part = ch.parts && ch.parts.la, low = part && part.userData.low, cap = part && part.userData.cap;
      if (!part || !low || !cap || !cap.userData.fit || !part.parent) return w;
      const rest = part.userData._armRestZ != null ? part.userData._armRestZ : 0;
      part.parent.updateWorldMatrix(true, false);
      _rsS.set(part.position.x, part.position.y, rest);
      part.parent.localToWorld(_rsS);
      _rsD.setFromMatrixScale(part.parent.matrixWorld);
      // (0.95 of the arm: the support elbow keeps a soft bend, ~40 degrees)
      const l = (-low.position.y - cap.userData.fit.wristY) * SUPPORT_REACH + PROTRACT_MAX;
      const maxD = l * _rsD.x;
      _rsD.subVectors(w, _rsS);
      const d = _rsD.length();
      if (d > maxD) w.copy(_rsS).addScaledVector(_rsD, maxD / d);
      return w;
    }
    /* Walk a handguard grip back toward the receiver until the arm lands it
       (bisection on the measured gap: no reach model to be wrong). */
    function supportLand(ch, prop, blend, tol, steps, floorY) {
      last.slide = 0;
      let gap = support(ch, prop, blend, 0, 3, floorY);
      const spec = specOf(prop);
      if (gap == null || gap <= tol || !spec.sup) return gap;
      let lo = 0, hi = 1;
      for (let i = 0; i < steps; i++) {
        const mid = (lo + hi) / 2;
        const g = support(ch, prop, blend, mid, 2, floorY);
        if (g != null && g > tol) lo = mid; else hi = mid;
      }
      last.slide = hi;
      return support(ch, prop, blend, hi, 3, floorY);
    }
    /* The hand's rest frame under the forearm (character.js placeBodyHand's
       hold basis) — what a reload blends toward while it carries the hand
       off the gun. */
    const REST_L = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, 1), V(1, 0, 0), V(0, 1, 0)));
    function supportOrient(ch, prop, w) {
      const spec = specOf(prop), hand = handOf(ch, -1);
      if (!spec || !spec.sup || !hand) return;
      const fit = hand.userData.fit;
      const z = sized(spec, fit.s / (prop.scale.x || 1));
      if (ch.setHandPose) ch.setHandPose("l", z.sPose);
      prop.getWorldQuaternion(_gq);
      _hq.copy(_gq).multiply(z.sQ);
      inRange(hand.parent);
      hand.quaternion.copy(_lq).invert().multiply(_hq);
      if (w > 0) hand.quaternion.slerp(REST_L, Math.min(1, w));
      if (CBZ.charWristTwist) CBZ.charWristTwist(ch, "l");          // the forearm pronates with the hand
      hand.position.set(0, fit.wristY, 0);
    }
    // where the support hand's grip is on this gun, world (for reach tests / floors)
    function supportPoint(ch, prop, out) {
      const spec = specOf(prop), hand = handOf(ch, -1);
      if (!spec || !spec.sup || !hand) return prop.localToWorld(out.set(0, 0, 0));
      const z = sized(spec, hand.userData.fit.s / (prop.scale.x || 1));
      prop.updateWorldMatrix(true, false);
      out.copy(z.sc);
      if (prop.userData._pumpDz) out.z += prop.userData._pumpDz;
      return prop.localToWorld(out);
    }
    /* The first man to draw a kind of gun paid for its model, its measures and the grasp
       that closes on it. All three are kept for everybody after him, so a body nobody sees
       takes each of the town's guns in hand behind the loading card (CBZ.beforePlay). */
    let dummy = null;
    function prepare(id) {
      // A real actor may already have warmed the default hold at spawn.
      if (LIKE.has(normalizeWeaponId(id) + "|0|")) return true;
      if (!dummy) { const ch = CBZ.makeCharacter && CBZ.makeCharacter({ build: "m", torso: 0x2c3440, collar: 0x2c3440, arms: 0x2c3440, legs: 0x23272e, shoes: 0x2b2b2b, skin: 0xc99b80, hair: 0x2a2018 }, 2); if (!ch || !ch.sockets) return false; dummy = { char: ch, group: ch.group }; }
      const at = socketOf(dummy), prop = at && buildActorWeapon(id); if (!prop) return false;
      at.add(prop); solves = 0;
      let ok = false; try { ok = ready(dummy.char, prop, true); solves = 0; lowReady(dummy.char, prop); } finally { solves = 0; at.remove(prop); }
      return ok;
    }
    /* THE HOLD ITSELF, AHEAD: what his hands close round, what stands out on him where he brings the gun, and how his arms go. In one
       step it was 60 to 75 ms on a phone, the step a squad drew on you in. */
    function* holdSteps(ch, prop, modes) {
      if (!readyOk(ch, prop)) return;
      yield* prepareGrips(ch, prop);
      if (CBZ.charArmTo.bodyVolumeSteps) yield* CBZ.charArmTo.bodyVolumeSteps(ch);
      yield;
      if (!readyOk(ch, prop)) return;
      // (worked out only: his arms, his hands and the gun lie as they lay whenever anybody can see them)
      const hr = handOf(ch, 1), hands = [hr, handOf(ch, -1)].filter(Boolean), arms = [ch.parts.ra, ch.parts.la], worn = wornId(ch), at = prop.parent; let was = null, posed = false;
      const seen = () => ({ n: solves, a: arms.map((a) => [a.quaternion.clone(), a.position.z, a.userData.low.rotation.clone(), a.userData._armRestZ]),
        h: hands.map((h) => [h.quaternion.clone(), h.position.clone(), h.userData.handPose]), p: [prop.position.clone(), prop.quaternion.clone(), prop.scale.clone()] });
      const soft = {
        put: function () {
          if (!posed) return; posed = false; solves = was.n;
          arms.forEach((a, i) => { const k = was.a[i]; a.quaternion.copy(k[0]); a.position.z = k[1]; a.userData.low.rotation.copy(k[2]); a.userData._armRestZ = k[3]; });
          hands.forEach((h, i) => { const k = was.h[i]; if (ch.setHandPose && k[2]) ch.setHandPose(i ? "l" : "r", k[2]); h.quaternion.copy(k[0]); h.position.copy(k[1]); });
          prop.position.copy(was.p[0]); prop.quaternion.copy(was.p[1]); prop.scale.copy(was.p[2]);
        },
        ok: function () { if (!readyOk(ch, prop) || prop.parent !== at || wornId(ch) !== worn) return false; was = seen(); posed = true; solves = 0; return true; },
      };
      for (const [level, mode] of modes || [[0], [0, "low"]]) {
        const key = readyKey(ch, prop, hr) + "|" + level + (mode ? "|" + mode : ""); if (READY.has(key)) continue;
        if (!soft.ok()) return;
        let C = null; try { C = yield* solveSteps(ch, prop, specOf(prop), null, level * PITCH_STEP, mode, null, soft); } finally { soft.put(); }
        if (!C) return;
        keepReady(key, prop, level, mode, C); yield;
      }
    }
    return {
      shot, shotFrom, muzzleAsked,
      prepare, prepareGrips, gripsKnown, holdSteps, prepared: function () { dummy = null; },
      fire, ready, pitchNpc, lowReady, carry, free, hipHold, chest, gripAt, tuckAt, poled, paired, isLong, gunInBody, readyDecay, support, supportLand, supportOrient, supportPoint, moveHand, LANDED, specOf, sized, stockZ, last,
      BLADE, BLADE_NECK, HEAD_UP, weld,
    };
  })();
  CBZ.gunHold = GH;
  if (CBZ.beforePlay) {
    CBZ.beforePlay(function* () {
      try { for (const id of ["sidearm", "smg", "carbine", "ak47", "shotgun"]) { GH.prepare(id); yield; } }
      finally { GH.prepared(); } // Release the temporary rig even when the card budget expires.
    });
  }

  const NAME_TO_ID = {
    Pistol: "sidearm",
    pistol: "sidearm",
    Sidearm: "sidearm",
    sidearm: "sidearm",
    Gun: "sidearm",
    gun: "sidearm",
    SMG: "smg",
    smg: "smg",
    Kestrel: "kestrel", kestrel: "kestrel", "kestrel 9": "kestrel",
    Tempest: "tempest", tempest: "tempest", "tempest carbine": "tempest",
    Ranger: "ranger", ranger: "ranger", "ranger dmr": "ranger",
    Carbine: "carbine",
    carbine: "carbine",
    Rifle: "carbine",
    rifle: "carbine",
    Shotgun: "shotgun",
    shotgun: "shotgun",
    Taser: "taser",
    taser: "taser",
    Revolver: "revolver", revolver: "revolver",
    "Desert Eagle": "deagle", deagle: "deagle",
    Uzi: "uzi", uzi: "uzi",
    "AK-47": "ak47", ak47: "ak47",   // the status rifle gets its OWN model (wood + banana mag) — it must be recognizable in NPC hands
    Sniper: "sniper", sniper: "sniper",
    LMG: "lmg", lmg: "lmg",
    // MELEE. Without these rows the fall-through below hands a 9 mm pistol to
    // anyone carrying a blade — "Shiv" is the name nine years of prison loot
    // tables use, "Shank" is what the weapon row calls itself, and both have
    // to land on the same model or an inmate frisked for a shiv draws a Glock.
    Shank: "shank", shank: "shank",
    Shiv: "shank", shiv: "shank",
    Bat: "bat", bat: "bat",
    Knife: "knife", knife: "knife",
    Machete: "machete", machete: "machete",
    Sword: "sword", sword: "sword",
    Katana: "katana", katana: "katana",
    Hatchet: "hatchet", hatchet: "hatchet",
    Pickaxe: "pickaxe", pickaxe: "pickaxe",
    Shovel: "shovel", shovel: "shovel",
    Crowbar: "crowbar", crowbar: "crowbar",
    Baton: "baton", baton: "baton",
  };

  const mat = {
    dark: new THREE.MeshLambertMaterial({ color: 0x161a20 }),
    black: new THREE.MeshLambertMaterial({ color: 0x080a0c }),
    bore: new THREE.MeshLambertMaterial({ color: 0x010203 }),
    steel: new THREE.MeshLambertMaterial({ color: 0x48515c }),
    worn: new THREE.MeshLambertMaterial({ color: 0x747f8c }),
    tan: new THREE.MeshLambertMaterial({ color: 0x8b6a42 }),
    polymer: new THREE.MeshLambertMaterial({ color: 0x232a24 }),
    brass: new THREE.MeshLambertMaterial({ color: 0xd6a33b }),
    redShell: new THREE.MeshLambertMaterial({ color: 0x9d2523 }),
    skin: new THREE.MeshLambertMaterial({ color: 0x161a20 }),
  };
  Object.keys(mat).forEach((k) => { mat[k]._shared = true; });

  // geometry cache: every armed actor rebuilds the same 8-24 boxes/cylinders
  // per weapon model — cops spawn in bursts, so uncached geometry was pure GC
  // churn (every other geometry factory in the repo caches; this one didn't).
  const GEO = new Map();
  function boxGeo(sx, sy, sz) {
    const k = "b" + sx + "," + sy + "," + sz;
    let g = GEO.get(k);
    if (!g) { g = new THREE.BoxGeometry(sx, sy, sz); g._shared = true; GEO.set(k, g); }
    return g;
  }
  function cylGeo(r, len) {
    const k = "c" + r + "," + len;
    let g = GEO.get(k);
    if (!g) { g = new THREE.CylinderGeometry(r, r, len, 12); g._shared = true; GEO.set(k, g); }
    return g;
  }

  function box(parent, sx, sy, sz, material, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(boxGeo(sx, sy, sz), material);
    m.position.set(x || 0, y || 0, z || 0);
    m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  function cyl(parent, r, len, material, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(cylGeo(r, len), material);
    m.position.set(x || 0, y || 0, z || 0);
    m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  function normalizeWeaponId(name) {
    if (!name) return "sidearm";
    const direct = CBZ.weaponById && CBZ.weaponById(name);
    const id = direct ? (direct.id || direct.key)
      : (NAME_TO_ID[name] || NAME_TO_ID[String(name).toLowerCase()]);
    /* PRISON_SHANK=0 means "give me the body this game had before the shank",
       and that body INCLUDED the bug the missing row was hiding: with no entry
       for a blade name, the fall-through below answered "sidearm", so asking
       this function what a shiv looks like handed back a 9 mm pistol. The
       revert has to reproduce that too, or the flag's off-side is a world that
       never existed and the A/B is measuring the wrong difference. */
    if (id === "shank" && CBZ.CONFIG && CBZ.CONFIG.PRISON_SHANK === false) return "sidearm";
    return id || "sidearm";
  }

  function weaponMeta(id) {
    if (CBZ.weaponById) {
      const meta = CBZ.weaponById(id);
      if (meta) return meta;
    }
    return { id, key: id, slot: id === "sidearm" || id === "taser" ? "pistol" : "long" };
  }

  function fallbackWeapon() {
    const g = new THREE.Group();
    box(g, 0.15, 0.10, 0.54, mat.steel, 0, 0.04, -0.3);
    box(g, 0.12, 0.23, 0.12, mat.dark, 0, -0.15, -0.02, -0.2);
    g.userData.muzzle = new THREE.Vector3(0, 0.06, -0.62);
    g.userData.fireGrip = { at: [-0.04, -0.02], rake: 0.2, gripW: 0.12, gripD: 0.12, trigger: [-0.06, -0.14] };
    return g;
  }

  /* `look` draws another model of the same row (weapons/appearances/rifles.js:
     an L85 or a Tavor fires as the carbine). It applies only to the row it
     is a look OF, so a man whose look is the Tavor still draws the M249 he
     was handed. */
  function lookFor(id, look) {
    const L = look && CBZ.WEAPON_LOOKS && CBZ.WEAPON_LOOKS[look];
    return L && L.base === id && CBZ.weaponAppearance && CBZ.weaponAppearance[look] ? look : null;
  }
  function buildActorWeapon(name, look) {
    const id = normalizeWeaponId(name);
    const meta = weaponMeta(id);
    look = lookFor(id, look);
    const builder = CBZ.weaponAppearance && CBZ.weaponAppearance[look || meta.appearanceFactory || meta.key || id];
    // noHand: the first-person grip hand is a viewmodel prop; a body already has hands
    const model = builder ? builder({ THREE, box, cyl, mat, noHand: true }) : fallbackWeapon();
    model.userData.weaponId = id;
    model.userData.weaponLook = look;
    model.userData.weaponSlot = meta.slot || "pistol";
    // Does this prop have a BARREL? Every consumer that reasons about aim —
    // muzzle direction, arm elevation, gunpoint reactions — has been able to
    // assume "a weapon is out" means "a gun is out", because until the shank
    // there was no other kind. Stamped once at build so a per-frame reader
    // never has to look the row up again.
    model.userData.weaponMelee = !!(meta.melee || model.userData.fist);
    model.userData.weaponHold = Object.assign({ heavy: 0, support: 0, stance: "" }, meta.hold || {});
    // REAL-DIMENSION SIZING (weapons/weapon-scale.js): the scalar is derived
    // from the researched real gun length so an NPC's rifle is the SAME size
    // as the player's — the old 0.82/0.92 pair drew NPC guns ~35% smaller
    // than the player's identical third-person gun ("guns feel small"). The
    // legacy pair stays as the fallback when the scale module is absent or
    // CBZ.CONFIG.WEAPON_REAL_SCALE=false.
    const heldScale = (CBZ.weaponHeldScale && CBZ.weaponHeldScale(id, look)) ||
      ((meta.slot === "pistol" || meta.slot === "utility") ? 0.92 : 0.82);
    model.scale.setScalar(heldScale);
    model.position.set(0.02, 0.02, 0.03);
    // barrel runs ALONG the forearm (grip in the hand, muzzle past the fingers)
    // so an extended arm points the gun FORWARD, upright. (+π/2, π) verified
    // numerically: arm −1.45 → barrel (0,−0.17,+0.99) forward, up (0,+0.99,…).
    model.rotation.set(Math.PI / 2, Math.PI, 0);
    model.traverse((obj) => {
      if (obj.material) obj.material.depthWrite = true;
    });
    return model;
  }

  /* ============================================================
     THE WEAPON/GROUND LAW

     A gun is geometry with mass, not a marker:
       • a held barrel samples the ground ALONG its whole length, including
         the muzzle point, and lifts only enough to stop intersecting it;
       • a released gun carries world velocity + angular momentum, substeps
         wall/ground contact, bounces, and settles on its measured thin side;
       • the pickup record follows the physical model, so the thing you grab
         is where the gun actually came to rest.

     This lives beside buildActorWeapon because that is the one owner which
     knows every gun's real model. Inventory, death and third-person posing
     consume it; none keeps a second gun-physics approximation.
     ============================================================ */
  const WP_REQUIRED = ["tp-held", "inventory-drops", "fps-death"];
  const wpAdopters = new Set();
  const wpBodies = [];
  const WP_CAP = 64;
  const WP_GRAVITY = 20.5;
  const WP_CLEAR = 0.012;
  const WP_CORPSE_CLEAR = 0.018;
  const WP_CORPSE_PASSES = 12;
  const wpBox = new THREE.Box3();
  const wpCorpseBox = new THREE.Box3();
  const wpLocalBox = new THREE.Box3();
  const wpInvRoot = new THREE.Matrix4();
  const wpRel = new THREE.Matrix4();
  const wpCorner = new THREE.Vector3();
  const wpSize = new THREE.Vector3();
  const wpCenter = new THREE.Vector3();
  const wpHalf = new THREE.Vector3();
  const wpPos = new THREE.Vector3();
  const wpLocalPos = new THREE.Vector3();
  const wpCenterOff = new THREE.Vector3();
  const wpAxisX = new THREE.Vector3();
  const wpAxisY = new THREE.Vector3();
  const wpAxisZ = new THREE.Vector3();
  const wpParentQ = new THREE.Quaternion();
  const wpWorldQ = new THREE.Quaternion();
  const wpDeltaQ = new THREE.Quaternion();
  const wpEuler = new THREE.Euler(0, 0, 0, "YXZ");
  const wpSpinEuler = new THREE.Euler();
  const wpSeenActors = new Set();
  const wpSeenParts = new Set();
  const WP_STATS = { attached: 0, settled: 0, wallHits: 0, groundHits: 0, corpseHits: 0 };

  function wpFinite(v, d) { return typeof v === "number" && isFinite(v) ? v : d; }
  function wpGround(x, z, fromY, override) {
    if (override) {
      const y = override(x, z, fromY);
      return isFinite(y) ? y : 0;
    }
    if (CBZ.groundAt) {
      try {
        const y = CBZ.groundAt(x, z, fromY);
        if (isFinite(y)) return y;
      } catch (e) {}
    }
    if (CBZ.floorAt) {
      try {
        const y = CBZ.floorAt(x, z);
        if (isFinite(y)) return y;
      } catch (e) {}
    }
    return 0;
  }

  // Mutates `dir` in place. Four samples catch a kerb/brow BETWEEN the hand
  // and muzzle; three passes account for the x/z samples moving inward as the
  // barrel pitches up. The final direction stays normalized and keeps azimuth.
  function wpSolveGroundDirection(origin, dir, length, clearance, groundFn) {
    length = Math.max(0.02, wpFinite(length, 0));
    clearance = Math.max(0, wpFinite(clearance, 0.05));
    if (!origin || !dir || length <= 0.02) return dir;
    const dl = Math.hypot(dir.x, dir.y, dir.z);
    if (!(dl > 1e-5)) return dir;
    dir.multiplyScalar(1 / dl);
    for (let pass = 0; pass < 3; pass++) {
      let needY = dir.y;
      for (let i = 1; i <= 4; i++) {
        const t = i * 0.25;
        const x = origin.x + dir.x * length * t;
        const z = origin.z + dir.z * length * t;
        const fromY = origin.y + Math.max(0, dir.y * length * t) + 0.45;
        const floor = wpGround(x, z, fromY, groundFn);
        needY = Math.max(needY, (floor + clearance - origin.y) / (length * t));
      }
      if (dir.y >= needY - 1e-5) break;
      const y = Math.min(0.985, Math.max(-0.985, needY));
      const h = Math.hypot(dir.x, dir.z);
      if (h < 1e-5) dir.set(0, 1, 0);
      else {
        const k = Math.sqrt(Math.max(0, 1 - y * y)) / h;
        dir.set(dir.x * k, y, dir.z * k);
      }
    }
    return dir.normalize();
  }

  function wpClearDirection(origin, dir, length, clearance) {
    if (CBZ.CONFIG.WEAPON_GROUND_PHYSICS === false) return dir;
    return wpSolveGroundDirection(origin, dir, length, clearance, null);
  }

  // Geometry bounds in the weapon ROOT's local frame. This is measured once
  // when the body is born; cached/shared child geometry remains untouched.
  function wpMeasureLocal(mesh) {
    wpLocalBox.makeEmpty();
    mesh.updateWorldMatrix(true, true);
    wpInvRoot.copy(mesh.matrixWorld).invert();
    mesh.traverse(function (o) {
      const geo = o.geometry;
      if (!geo) return;
      if (!geo.boundingBox && geo.computeBoundingBox) geo.computeBoundingBox();
      const b = geo.boundingBox;
      if (!b || b.isEmpty()) return;
      wpRel.multiplyMatrices(wpInvRoot, o.matrixWorld);
      for (let ix = 0; ix < 2; ix++) for (let iy = 0; iy < 2; iy++) for (let iz = 0; iz < 2; iz++) {
        wpCorner.set(ix ? b.max.x : b.min.x, iy ? b.max.y : b.min.y, iz ? b.max.z : b.min.z);
        wpLocalBox.expandByPoint(wpCorner.applyMatrix4(wpRel));
      }
    });
    if (wpLocalBox.isEmpty()) {
      wpCenter.set(0, 0, 0); wpHalf.set(0.28, 0.08, 0.12);
    } else {
      wpLocalBox.getCenter(wpCenter);
      wpLocalBox.getSize(wpSize);
      wpHalf.copy(wpSize).multiplyScalar(0.5);
    }
    const sx = Math.abs(mesh.scale.x || 1), sy = Math.abs(mesh.scale.y || 1), sz = Math.abs(mesh.scale.z || 1);
    return {
      center: new THREE.Vector3(wpCenter.x * sx, wpCenter.y * sy, wpCenter.z * sz),
      half: new THREE.Vector3(wpHalf.x * sx, wpHalf.y * sy, wpHalf.z * sz),
    };
  }

  function wpMeasureSpan(b) {
    wpCenterOff.copy(b.center).applyQuaternion(b.q);
    wpAxisX.set(1, 0, 0).applyQuaternion(b.q);
    wpAxisY.set(0, 1, 0).applyQuaternion(b.q);
    wpAxisZ.set(0, 0, 1).applyQuaternion(b.q);
    const ext = Math.abs(wpAxisX.y) * b.half.x +
      Math.abs(wpAxisY.y) * b.half.y +
      Math.abs(wpAxisZ.y) * b.half.z;
    const cy = b.pos.y + wpCenterOff.y;
    b.bottom = cy - ext;
    b.top = cy + ext;
    return b;
  }

  function wpWrite(b) {
    const m = b.mesh;
    if (!m) return;
    const parent = m.parent;
    if (parent) {
      parent.updateWorldMatrix(true, false);
      wpLocalPos.copy(b.pos);
      parent.worldToLocal(wpLocalPos);
      m.position.copy(wpLocalPos);
      parent.getWorldQuaternion(wpParentQ);
      m.quaternion.copy(wpParentQ.invert()).multiply(b.q);
    } else {
      m.position.copy(b.pos);
      m.quaternion.copy(b.q);
    }
    m.updateMatrixWorld(true);
  }

  function wpSyncRecord(b) {
    const r = b.record;
    if (!r) return;
    r.x = b.pos.x; r.z = b.pos.z; r.y = b.pos.y;
    r.y0 = b.settled ? b.supportY : b.pos.y;
  }

  // A dead actor is not scenery. Prison death drops are born beside the body
  // which owned them, so floor/wall-only physics lets a perfectly solid gun or
  // torch finish inside the torso while the corpse topples. Consume the real
  // articulated rig here: each anatomical mesh contributes its current world
  // AABB, including the group's fall rotation and the limb pose. No guessed
  // corpse capsule and no prison-local second weapon solver.
  const WP_CORPSE_SLOT_KEYS = [
    "torso", "collar", "pelvis", "legs", "legsLower", "shoes",
    "arms", "armsLower", "hands", "head",
  ];

  function wpEachCorpsePart(b, visit) {
    wpSeenActors.clear();
    const lists = [CBZ.guards, CBZ.npcs, CBZ.cityPeds, CBZ.cityCops, CBZ.cityMedics];
    const scanActor = function (actor, group, ch) {
      if (!actor || !actor.dead || !group || !group.parent || group.visible === false || !ch || !ch.skinSlots) return true;
      if (wpSeenActors.has(actor)) return true;
      wpSeenActors.add(actor);
      const dx = b.pos.x - group.position.x, dz = b.pos.z - group.position.z;
      const metric = ch.metric || (group.userData && group.userData.characterMetric) || {};
      const reach = Math.max(2.4, wpFinite(metric.height, 1.82) + Math.max(b.half.x, b.half.z) + 0.55);
      if (dx * dx + dz * dz > reach * reach) return true;
      wpSeenParts.clear();
      for (let k = 0; k < WP_CORPSE_SLOT_KEYS.length; k++) {
        const slot = ch.skinSlots[WP_CORPSE_SLOT_KEYS[k]] || [];
        for (let i = 0; i < slot.length; i++) {
          const part = slot[i];
          if (!part || !part.isMesh || !part.parent || part.visible === false || wpSeenParts.has(part)) continue;
          wpSeenParts.add(part);
          const geo = part.geometry;
          if (!geo) continue;
          if (!geo.boundingBox && geo.computeBoundingBox) geo.computeBoundingBox();
          if (!geo.boundingBox || geo.boundingBox.isEmpty()) continue;
          part.updateWorldMatrix(true, false);
          wpCorpseBox.copy(geo.boundingBox).applyMatrix4(part.matrixWorld);
          // A toppled voxel rig can extend a hidden sliver below the floor. That
          // buried volume must not shove a floor-resting weapon away from air.
          const cx = (wpCorpseBox.min.x + wpCorpseBox.max.x) * 0.5;
          const cz = (wpCorpseBox.min.z + wpCorpseBox.max.z) * 0.5;
          const floor = wpGround(cx, cz, wpCorpseBox.max.y + 0.3);
          wpCorpseBox.min.y = Math.max(wpCorpseBox.min.y, floor - 0.01);
          if (wpCorpseBox.max.y <= wpCorpseBox.min.y + 0.006) continue;
          if (visit(wpCorpseBox, actor, part) === false) return false;
        }
      }
      return true;
    };
    for (let l = 0; l < lists.length; l++) {
      const list = lists[l] || [];
      for (let i = 0; i < list.length; i++) if (scanActor(list[i], list[i] && list[i].group, list[i] && list[i].char) === false) return;
    }
    // Player-death weapon drops use the same law even though the player record
    // stores its render group on CBZ.playerChar rather than `player.group`.
    if (CBZ.player && CBZ.player.dead && CBZ.playerChar) {
      scanActor(CBZ.player, CBZ.playerChar.group, CBZ.playerChar);
    }
  }

  function wpCorpseOverlapCount(b) {
    if (!b || !b.mesh || !b.mesh.parent || !b.corpseCollision) return 0;
    wpWrite(b);
    wpBox.setFromObject(b.mesh);
    let overlaps = 0;
    wpEachCorpsePart(b, function (c) {
      const ox = Math.min(wpBox.max.x, c.max.x) - Math.max(wpBox.min.x, c.min.x);
      const oy = Math.min(wpBox.max.y, c.max.y) - Math.max(wpBox.min.y, c.min.y);
      const oz = Math.min(wpBox.max.z, c.max.z) - Math.max(wpBox.min.z, c.min.z);
      if (ox > 0.004 && oy > 0.004 && oz > 0.004) overlaps++;
    });
    return overlaps;
  }

  function wpResolveCorpses(b) {
    const contact = { hit: false, landed: false, impact: 0 };
    if (!b.corpseCollision || !b.mesh || !b.mesh.parent) return contact;
    for (let pass = 0; pass < WP_CORPSE_PASSES; pass++) {
      wpWrite(b);
      wpBox.setFromObject(b.mesh);
      let moved = false;
      wpEachCorpsePart(b, function (c) {
        const ox = Math.min(wpBox.max.x, c.max.x) - Math.max(wpBox.min.x, c.min.x);
        const oy = Math.min(wpBox.max.y, c.max.y) - Math.max(wpBox.min.y, c.min.y);
        const oz = Math.min(wpBox.max.z, c.max.z) - Math.max(wpBox.min.z, c.min.z);
        if (ox <= 0.001 || oy <= 0.001 || oz <= 0.001) return true;

        const sx0 = c.min.x - wpBox.max.x - WP_CORPSE_CLEAR;
        const sx1 = c.max.x - wpBox.min.x + WP_CORPSE_CLEAR;
        const sx = Math.abs(sx0) <= Math.abs(sx1) ? sx0 : sx1;
        const sz0 = c.min.z - wpBox.max.z - WP_CORPSE_CLEAR;
        const sz1 = c.max.z - wpBox.min.z + WP_CORPSE_CLEAR;
        const sz = Math.abs(sz0) <= Math.abs(sz1) ? sz0 : sz1;
        // Corpse volume below the weapon is support. Never resolve downward
        // through the floor; an overhead hit either sets the object on top or
        // lets the smaller horizontal separation roll it clear.
        const sy = c.max.y - wpBox.min.y + WP_CORPSE_CLEAR;
        const ax = Math.abs(sx), ay = Math.abs(sy), az = Math.abs(sz);
        if (ay <= ax && ay <= az) {
          const impact = Math.max(0, -b.vy);
          b.pos.y += sy;
          if (b.vy < 0) b.vy = 0;
          b.vx *= 0.70; b.vz *= 0.70;
          contact.landed = true;
          contact.impact = Math.max(contact.impact, impact);
        } else if (ax <= az) {
          b.pos.x += sx;
          if ((sx > 0 && b.vx < 0) || (sx < 0 && b.vx > 0)) b.vx *= -0.24;
          else b.vx *= 0.55;
        } else {
          b.pos.z += sz;
          if ((sz > 0 && b.vz < 0) || (sz < 0 && b.vz > 0)) b.vz *= -0.24;
          else b.vz *= 0.55;
        }
        b.wx *= 0.72; b.wy *= 0.72; b.wz *= 0.72;
        wpMeasureSpan(b);
        WP_STATS.corpseHits++;
        contact.hit = moved = true;
        return false; // recompute the weapon box before resolving another part
      });
      if (!moved) break;
    }
    wpWrite(b);
    return contact;
  }

  function wpClatter(b, impact) {
    if (b.sounded || impact < 1.4 || !CBZ.sfx) return;
    if (CBZ.camera) {
      const dx = b.pos.x - CBZ.camera.position.x, dz = b.pos.z - CBZ.camera.position.z;
      if (dx * dx + dz * dz > 70 * 70) return;
    }
    b.sounded = true;
    try { CBZ.sfx(b.sound || "shell"); } catch (e) {}
  }

  function wpRestOnGround(b) {
    // Set the model's REAL lowest vertex on the highest support under its
    // footprint. The corner/centre sweep prevents a long rifle bridging a
    // kerb or slope from leaving one end below the surface.
    wpWrite(b);
    wpBox.setFromObject(b.mesh);
    let support = -Infinity;
    const xs = [wpBox.min.x, (wpBox.min.x + wpBox.max.x) * 0.5, wpBox.max.x];
    const zs = [wpBox.min.z, (wpBox.min.z + wpBox.max.z) * 0.5, wpBox.max.z];
    const fromY = wpBox.max.y + 0.5;
    for (let ix = 0; ix < 3; ix++) for (let iz = 0; iz < 3; iz++) {
      support = Math.max(support, wpGround(xs[ix], zs[iz], fromY));
    }
    if (!isFinite(support)) support = wpGround(b.pos.x, b.pos.z, b.pos.y + 0.5);
    b.pos.y += support + WP_CLEAR - wpBox.min.y;
    b.supportY = support;
    wpMeasureSpan(b);
    wpWrite(b);
    return support;
  }

  function wpSettle(b) {
    // A firearm rests on a SIDE, never balanced upright on its grip. Keep the
    // tumble's yaw so two drops do not form a copied row.
    wpEuler.setFromQuaternion(b.q, "YXZ");
    wpEuler.set(0, wpEuler.y, b.side * (Math.PI / 2 - 0.06), "YXZ");
    b.q.setFromEuler(wpEuler);
    b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0;
    b.settled = true;
    wpRestOnGround(b);
    // Resting against a corpse is still resting: separate from the actual
    // posed body after the ground snap, then keep tracking this body while the
    // corpse finishes its fall so a later frame cannot rotate through it.
    wpResolveCorpses(b);
    wpSyncRecord(b);
    WP_STATS.settled++;
  }

  function wpStepResting(b) {
    wpRestOnGround(b);
    wpResolveCorpses(b);
    wpMeasureSpan(b);
    wpWrite(b);
    wpSyncRecord(b);
  }

  function wpRelease(bodyOrMesh) {
    const body = bodyOrMesh && bodyOrMesh.mesh ? bodyOrMesh
      : bodyOrMesh && bodyOrMesh.userData && bodyOrMesh.userData.weaponBody;
    if (!body) return false;
    body.dead = true;
    if (body.mesh && body.mesh.userData && body.mesh.userData.weaponBody === body) {
      delete body.mesh.userData.weaponBody;
    }
    const i = wpBodies.indexOf(body);
    if (i >= 0) wpBodies.splice(i, 1);
    return true;
  }

  function wpDrop(mesh, opts) {
    opts = opts || {};
    if (!mesh || CBZ.CONFIG.WEAPON_GROUND_PHYSICS === false) return null;
    if (mesh.userData && mesh.userData.weaponBody) wpRelease(mesh);
    while (wpBodies.length >= WP_CAP) {
      const old = wpBodies.shift();
      if (old && old.mesh && old.mesh.parent) wpSettle(old);
    }
    const bounds = wpMeasureLocal(mesh);
    mesh.getWorldPosition(wpPos);
    mesh.getWorldQuaternion(wpWorldQ);
    const body = {
      mesh: mesh, record: opts.record || null, source: opts.source || "unknown",
      pos: wpPos.clone(), q: wpWorldQ.clone(), center: bounds.center, half: bounds.half,
      vx: wpFinite(opts.vx, 0), vy: wpFinite(opts.vy, 0), vz: wpFinite(opts.vz, 0),
      wx: wpFinite(opts.wx, (Math.random() - 0.5) * 10),
      wy: wpFinite(opts.wy, (Math.random() - 0.5) * 8),
      wz: wpFinite(opts.wz, (Math.random() - 0.5) * 12),
      wallR: Math.max(0.05, Math.min(0.22, Math.min(bounds.half.x, bounds.half.z) * 0.7)),
      side: opts.side === -1 ? -1 : opts.side === 1 ? 1 : (Math.random() < 0.5 ? -1 : 1),
      sound: opts.sound || "shell", sounded: false, bounces: 0, t: 0,
      bottom: 0, top: 0, supportY: 0, settled: false, dead: false,
      corpseCollision: !!opts.corpseCollision,
    };
    mesh.userData = mesh.userData || {};
    mesh.userData.weaponBody = body;
    wpBodies.push(body);
    wpMeasureSpan(body);
    wpSyncRecord(body);
    WP_STATS.attached++;
    return body;
  }

  function wpStepBody(b, dt) {
    const speed = Math.hypot(b.vx, b.vy, b.vz);
    const steps = Math.max(1, Math.min(8, Math.ceil(speed * dt / 0.24)));
    const sdt = dt / steps;
    for (let n = 0; n < steps && !b.settled; n++) {
      b.t += sdt;
      b.vy -= WP_GRAVITY * sdt;
      b.pos.x += b.vx * sdt; b.pos.y += b.vy * sdt; b.pos.z += b.vz * sdt;
      wpSpinEuler.set(b.wx * sdt, b.wy * sdt, b.wz * sdt, "XYZ");
      wpDeltaQ.setFromEuler(wpSpinEuler);
      b.q.multiply(wpDeltaQ).normalize();
      wpMeasureSpan(b);

      if (CBZ.collide) {
        const ox = b.pos.x, oz = b.pos.z;
        CBZ.collide(b.pos, b.wallR, b.bottom, b.top);
        if (Math.abs(b.pos.x - ox) > 1e-5) { b.vx *= -0.24; WP_STATS.wallHits++; }
        if (Math.abs(b.pos.z - oz) > 1e-5) { b.vz *= -0.24; WP_STATS.wallHits++; }
        if (b.pos.x !== ox || b.pos.z !== oz) { b.wx *= 0.72; b.wy *= 0.72; b.wz *= 0.72; wpMeasureSpan(b); }
      }

      const corpseContact = wpResolveCorpses(b);
      if (corpseContact.landed) {
        const impact = corpseContact.impact;
        wpClatter(b, impact);
        if (impact > 1.45 && b.bounces < 2) {
          b.bounces++;
          b.vy = impact * (b.bounces === 1 ? 0.18 : 0.10);
          b.vx *= 0.48; b.vz *= 0.48;
          b.wx *= 0.45; b.wy *= 0.40; b.wz *= 0.45;
        } else {
          wpSettle(b);
          break;
        }
      }

      const support = wpGround(b.pos.x, b.pos.z, b.top + 0.2);
      if (b.bottom <= support && b.vy <= 0) {
        const impact = -b.vy;
        b.pos.y += support + WP_CLEAR - b.bottom;
        b.supportY = support;
        WP_STATS.groundHits++;
        wpClatter(b, impact);
        if (impact > 1.45 && b.bounces < 2) {
          b.bounces++;
          b.vy = impact * (b.bounces === 1 ? 0.22 : 0.12);
          b.vx *= 0.52; b.vz *= 0.52;
          b.wx *= 0.48; b.wy *= 0.42; b.wz *= 0.48;
        } else wpSettle(b);
      }
      const airDrag = Math.pow(0.985, sdt);
      b.vx *= airDrag; b.vz *= airDrag;
      if (b.t > 4 && !b.settled) wpSettle(b);
    }
    if (!b.settled) { wpWrite(b); wpSyncRecord(b); }
  }

  if (CBZ.onUpdate) CBZ.onUpdate(37.45, function (dt) {
    if (CBZ.CONFIG.WEAPON_GROUND_PHYSICS === false) return;
    dt = Math.min(0.1, Math.max(0, dt || 0));
    for (let i = wpBodies.length - 1; i >= 0; i--) {
      const b = wpBodies[i];
      if (!b || b.dead || !b.mesh || !b.mesh.parent ||
          !b.mesh.userData || b.mesh.userData.weaponBody !== b) {
        wpBodies.splice(i, 1); continue;
      }
      if (b.settled) {
        if (b.corpseCollision) wpStepResting(b);
        else wpBodies.splice(i, 1);
      } else wpStepBody(b, dt);
    }
  });

  CBZ.weaponPhysics = {
    clearDirection: wpClearDirection,
    drop: wpDrop,
    release: wpRelease,
    adopt: function (id) { if (id) wpAdopters.add(String(id)); },
  };
  CBZ.weaponPhysicsAudit = function () {
    const o = new THREE.Vector3(0, 0.55, 0);
    const d = new THREE.Vector3(0.12, -0.82, 0.56).normalize();
    const testGround = function (x, z) { return 0.08 + z * 0.20 + Math.max(0, x - 0.18) * 0.28; };
    wpSolveGroundDirection(o, d, 1.55, 0.05, testGround);
    let solverPenetration = 0;
    for (let i = 1; i <= 8; i++) {
      const t = i / 8;
      const x = o.x + d.x * 1.55 * t, z = o.z + d.z * 1.55 * t;
      const y = o.y + d.y * 1.55 * t;
      if (y < testGround(x, z) + 0.05 - 1e-4) solverPenetration++;
    }
    let underground = 0, active = 0, corpseOverlaps = 0, corpseTracked = 0;
    for (let i = 0; i < wpBodies.length; i++) {
      const b = wpBodies[i];
      if (!b.settled) active++;
      wpMeasureSpan(b);
      if (b.bottom < wpGround(b.pos.x, b.pos.z, b.top + 0.2) - 0.02) underground++;
      if (b.corpseCollision) {
        corpseTracked++;
        corpseOverlaps += wpCorpseOverlapCount(b);
      }
    }
    const missing = WP_REQUIRED.filter(function (id) { return !wpAdopters.has(id); });
    return {
      required: WP_REQUIRED.length, adopted: wpAdopters.size, missing: missing,
      solverPenetration: solverPenetration, active: active, tracked: wpBodies.length,
      underground: underground, cap: WP_CAP,
      attached: WP_STATS.attached, settled: WP_STATS.settled,
      wallHits: WP_STATS.wallHits, groundHits: WP_STATS.groundHits,
      corpseTracked: corpseTracked, corpseOverlaps: corpseOverlaps, corpseHits: WP_STATS.corpseHits,
    };
  };

  function disposeGroup(group) {
    group.traverse((obj) => {
      // cached weapon geometries (_shared) outlive any one prop — disposing
      // them would evict the GL buffers out from under every other armed actor
      if (obj.geometry && obj.geometry.dispose && !obj.geometry._shared) obj.geometry.dispose();
      if (obj.material) {
        const m = obj.material;
        if (Array.isArray(m)) m.forEach((x) => x && !x._shared && x.dispose && x.dispose());
        else if (!m._shared && m.dispose) m.dispose();
      }
    });
  }

  function socketOf(actor) {
    const ch = actor && actor.char;
    return ch && ch.sockets && (ch.sockets.thirdPersonWeapon || ch.sockets.weapon || ch.sockets.rightHand);
  }

  // THE HAND CLOSES ON WHAT IT HOLDS (CBZ.gunHold above): the thing is seated in
  // the fist, a gun by its grip, a blade or a club by its handle; nothing =
  // relaxed. Seat-only here (the arms may belong to anyone this frame);
  // setReadyPose poses both arms from the same cached solve.
  function gripHand(actor, prop) {
    const ch = actor && actor.char;
    if (!ch || !ch.setHandPose) return;
    if (prop && prop.visible && prop.userData.fist && CBZ.carry && CBZ.carry.wield(ch, prop)) return;
    if (prop && prop.visible && !(prop.userData && prop.userData.weaponMelee) && GH.ready(ch, prop, false)) return;
    ch.setHandPose("r", !prop || !prop.visible ? "relaxed"
      : (prop.userData && prop.userData.weaponMelee ? "grip" : "pistol"));
  }
  /* WHO WAS TAUGHT. Police, soldiers, guards, agents hold a pistol in both hands;
     a man who bought his off a man in a car park does not. (Not in the prison: its
     guards have a torch in the other one. Not behind a riot shield.) */
  const TAUGHT = /guard|security|soldier|agent|marshal|deputy|police|officer|detective|bodyguard|swat|sergeant|ranger|sheriff/i;
  function drilledHold(a, prop) {
    const ud = prop.userData, off = ud.weaponId === "taser" || a.isPlayer || holdClassOf(prop) !== "handgun" ||
      !!(CBZ.game && CBZ.game.mode === "escape") || !!(CBZ.riotShield && CBZ.riotShield.held(a.char)) || a._offHandBusy > (CBZ.now || 0);
    let two = false;
    if (!off) {
      two = a._taught;
      if (two == null) two = a._taught = !!(a.kind === "cop" || a.swat || a._protUnit || a._vipGuard || a.organization === "military" || a.organization === "state" ||
        /^army/.test(a.organization || "") || (TAUGHT.test(a.job || "") && !/gang|lifeguard|estate|ramp|gate|travel/i.test(a.job || "")));
    }
    if (!!ud.drilled === !!two) return;
    ud.drilled = two || undefined;                           // the other way to hold it is another answer
    ud._holdSpec = undefined; ud._ready = ud._low = ud._carry = null; if (ud._readyLv) ud._readyLv.clear();
  }
  function syncActorWeapon(actor) {
    const prop = syncActorWeaponProp(actor);
    if (prop) drilledHold(actor, prop);
    gripHand(actor, prop);
    return prop;
  }
  function syncActorWeaponProp(actor, build) {                 // (build: make it though it is in the leather; whoever asks hides it)
    if (!actor || !actor.char) return null;
    // HOLSTER GATE: armed=false (police.js holsterGun ships exactly this) and
    // the canonical _holstered flag both mean "gun's in the leather" — hide the
    // prop but KEEP it socketed with its id intact, so the next draw is a free
    // visibility flip (a rebuild is for weapon SWAPS only). _gunLowered /
    // _gunHidden are deliberately NOT honored here: an explicit sync call is a
    // firing path saying "gun out NOW" (police fireAt clears its lowering
    // first) — the per-frame pose pass is what enforces those visual stows.
    // A DISCIPLINED BODY (one CBZ.gunDiscipline has a record for: every city
    // ped and cop) shows the gun only while the discipline has it drawn. A
    // spawn-time sync used to put every armed guard's pistol in his hand for
    // the rest of the day.
    // City only: GD.tick runs in the city's poseList and nowhere else, so a
    // record left on a jail / battle body by a stray GD.trigger (actorAimAt's)
    // would sit at lv 0 forever and hide his gun for good.
    const governed = !actor.isPlayer && !!CBZ.game && CBZ.game.mode === "city";
    const shouldShow = !!build || !!(actor.armed && !actor.dead && !actor._holstered && (!governed || GD.rec(actor).lv >= 2));
    const id = shouldShow ? normalizeWeaponId(actor.weapon || (actor.swat ? "SMG" : "Pistol")) : null;
    if (!shouldShow) {
      if (actor._weaponProp) actor._weaponProp.visible = false;
      return null;
    }
    const socket = socketOf(actor);
    if (!socket) return null;
    const key = actor.weaponLook ? id + "@" + actor.weaponLook : id;
    if (!actor._weaponProp || actor._weaponPropId !== key) {
      if (actor._weaponProp && actor._weaponProp.parent) actor._weaponProp.parent.remove(actor._weaponProp);
      if (actor._weaponProp) disposeGroup(actor._weaponProp);
      actor._weaponProp = buildActorWeapon(id, actor.weaponLook);
      actor._weaponPropId = key;
    }
    if (actor._weaponProp.parent !== socket) socket.add(actor._weaponProp);
    actor._weaponProp.visible = !(governed && GD.rec(actor).hipT != null && GD.rec(actor).hipT < DRAW.reach);      // (his hand is not on it yet)
    return actor._weaponProp;
  }

  /* THE GUN HE HAS NOT DRAWN YET is made, put where it hangs in his hand, unseen, and held once: for whoever is armed and has just come
     to be (police.js, peds.js), a piece at a time while nothing happens. Drawing it is then a matter of showing it. */
  const gunName = (a) => a.weapon || a._beltGun || (a.swat ? "SMG" : "Pistol"), gunKey = (a) => { const id = normalizeWeaponId(gunName(a)); return a.weaponLook ? id + "@" + a.weaponLook : id; };
  /* HE REACHES FOR IT WHEN IT IS READY. Who drew before his gun was made, or before it was known how his hand closes on it, had
     both done in the step he decided to: 50 to 81 ms. Nothing of the draw is to be seen yet, so all hands go to it and he begins
     a few steps later; a third of a second is the most he waits. */
  function mayReach(a, r, dt) {
    const prop = a._weaponProp;
    if (!CBZ.inPieces || CBZ.cardUp || !a.char || prop && prop.visible || (r.reachT = (r.reachT || 0) + Math.min(dt, 0.033)) > 0.35 ||
        prop && a._weaponPropId === gunKey(a) && GH.gripsKnown(a.char, prop)) { r.reachT = 0; return true; }
    CBZ.gunSoon(a);
    if (a._gunJ) a._gunJ.first(12);
    return !a._gunJ;
  }
  // (and who puts away what he has only held far off, where nobody works out a grip: he keeps it down a few steps longer)
  function mayStow(a, r, dt) {
    const ch = a.char, prop = a._weaponProp;
    if (r.stowT > 0 || !CBZ.inPieces || CBZ.cardUp || GH.gripsKnown(ch, prop) || (r.reachT += Math.min(dt, 0.033)) > 0.35) { if (r.stowJ) { r.stowJ.drop(); r.stowJ = null; } return true; }
    if (!r.stowJ) r.stowJ = CBZ.inPieces(GH.prepareGrips(ch, prop), { name: "a gun he puts away", soon: true, gone: () => CBZ.bodyGone(a, ch) });
    r.stowJ.first(12);
    return r.stowJ.done;
  }
  CBZ.gunReach = (a, dt) => mayReach(a, GD.rec(a), dt || 0.016);          // (whoever would shoot with it this step: police.js fireAt)
  CBZ.gunSoon = function (a) {
    if (!a || !a.char || a.dead || a.isPlayer || a._gunJ && !a._gunJ.done || !CBZ.inPieces || CBZ.cardUp || !CBZ.game || CBZ.game.state !== "playing") return;
    const name = gunName(a), id = normalizeWeaponId(name), key = gunKey(a), ch = a.char;
    gunJobs.set(ch, a);
    a._gunJ = CBZ.inPieces((function* () {
      try {
        const fine = () => !a.dead && a.char === ch && (a.weapon || a._beltGun || name) === name;
        if (!fine()) return;
        if (!a._weaponProp || a._weaponPropId !== key) {
          if (a._weaponProp && a._weaponProp.visible) return;
          const make = () => buildActorWeapon(id, a.weaponLook), prop = CBZ.gunSteps ? yield* CBZ.gunSteps(make) : make(), at = socketOf(a); if (!prop || !at || !fine() || a._weaponProp && a._weaponProp.visible) return;
          if (a._weaponProp) { if (a._weaponProp.parent) a._weaponProp.parent.remove(a._weaponProp); disposeGroup(a._weaponProp); }
          prop.visible = false; a._weaponProp = prop; a._weaponPropId = key; at.add(prop); yield;
        }
        const prop = a._weaponProp;
        if (!fine() || !prop || prop.visible || a._weaponPropId !== key) return;
        drilledHold(a, prop);
        if (!prop.userData.weaponMelee && !prop.userData.fist) {
          for (const step of GH.holdSteps(ch, prop)) {
            yield step;
            if (!fine() || a._weaponProp !== prop) return;
          }
        }
      } finally { a._gunJ = null; gunJobs.delete(ch); }
    })(), { name: "a gun he may draw", near: true, gone: () => CBZ.bodyGone(a, ch) });
  };

  function actorForward(actor, out) {
    const g = actor && actor.group;
    if (g) {
      g.updateMatrixWorld(true);
      out.set(0, 0, 1).applyQuaternion(g.getWorldQuaternion(quat)).normalize();
      return out;
    }
    return out.set(0, 0, 1);
  }

  function actorMuzzle(actor, out) {
    out = out || new THREE.Vector3();
    const prop = syncActorWeapon(actor);
    if (prop && prop.userData && prop.userData.muzzle) {
      if (actor && actor.group) actor.group.updateMatrixWorld(true);
      prop.updateMatrixWorld(true);
      prop.localToWorld(out.copy(prop.userData.muzzle));
      GH.muzzleAsked(actor, out);
      return out;
    }
    const socket = socketOf(actor);
    if (socket) {
      if (actor && actor.group) actor.group.updateMatrixWorld(true);
      socket.updateMatrixWorld(true);
      return socket.localToWorld(out.set(0, 0.04, 0.45));
    }
    actorForward(actor, fwd);
    const pos = actor && actor.pos ? actor.pos : { x: 0, y: 0, z: 0 };
    return out.set(pos.x, (pos.y || 0) + 1.42, pos.z).addScaledVector(fwd, 0.46);
  }

  /* ON THE MARK: a shooter fires when his body (and so his gun) is turned
     onto what he is shooting at. actorAimAt turns a body at a bounded 7 rad/s
     and the fire paths used to shoot on the same call regardless, so a man
     still turning sent his round, and his flash, out of the side of a gun
     pointed somewhere else (measured: median 43 degrees off the bore).
     Returns true when the gun is on him (within ~20 degrees of yaw). Off it,
     the body keeps turning; a man who has been bringing it round for most of
     a second gets there (the mover pulling him toward his walk line must not
     be able to hold his fire forever). */
  const ON_MARK = 0.35, ON_MARK_MAX = 0.7;
  function actorOnMark(actor, target, dt) {
    if (!actor || !target || !actor.group) return true;
    const ap = actor.pos || actor.group.position, tp = target.pos || (target.group && target.group.position);
    if (!ap || !tp) return true;
    const dx = tp.x - ap.x, dz = tp.z - ap.z;
    if (dx * dx + dz * dz < 0.25) return true;
    const want = Math.atan2(dx, dz);
    let d = (want - actor.group.rotation.y) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
    if (Math.abs(d) <= ON_MARK) {
      actor._offMarkAt = 0;
      /* THE ROUND GOES WHEN THE GUN IS UP. A drawn gun at low ready is raised
         first (poseList's blend, ~0.16 s): the shot, its flash and its tracer
         leave a gun pointed at the man, not one still coming up off the leg.
         Only while it IS coming up: a gun held low on purpose (a wall in the
         way, a challenge) is not raised by the blend, and the shot path is
         what clears those (city/combat.js's muzzle test), so it never waits. */
      const up = actor.isPlayer ? null : GD.raised(actor);
      if (up != null && up < 0.9) {
        GD.trigger(actor, "fired", 3);
        if (GD.aiming(actor)) return false;
      }
      return true;
    }
    // real time, not calls: a cop asks once per shot cycle, a ped every few frames
    const t = (CBZ.now || 0) / 1000;    // seconds (the game's: the draw ledger's runs in the city only)
    const since = actor._offMarkLast ? t - actor._offMarkLast : 9;
    if (!actor._offMarkAt || since > 0.5) actor._offMarkAt = t;
    actor._offMarkLast = t;
    const late = t - actor._offMarkAt;
    /* WHERE HE IS TO TURN IS SAID HERE; the turning is done every frame, with
       his arms (pivot, below). Done here it was one jump per question: a twentieth
       of a second's worth each time, 21 rad/s for a man asked every frame.
       (Somebody no such pass looks after still turns here, by the time since.) */
    actor._markYaw = want; actor._markTill = t + 0.3;
    actorAimAt(actor, target, t - (actor._pivotAt || -9) < 0.3 || since > 0.5 ? 0 : Math.min(0.05, since));
    if (late < ON_MARK_MAX) return false;
    /* STILL NOT ROUND: something else is turning him (the mover, toward where he
       walks). He used to be put on the mark in one frame, up to half a turn. The
       mover is told to face it instead (peds.js holds a facing at a man's own
       rate), and he fires when he is round, or in any case once he has had as
       long again, from wherever that has brought him. */
    if (CBZ.cityPedFaceYaw && !actor.isPlayer) CBZ.cityPedFaceYaw(actor, want, 0.4);
    if (late < ON_MARK_MAX * 2 && Math.abs(d) > ON_MARK) return false;
    actor._offMarkAt = 0;
    return true;
  }

  const PIVOT = 7;                       // rad/s: a man coming round fast
  function pivot(a, dt) {
    const t = (CBZ.now || 0) / 1000;
    if (!(a._markTill > t) || !a.group) return;
    a._pivotAt = t;
    let d = (a._markYaw - a.group.rotation.y) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
    const mx = PIVOT * Math.min(dt, 0.05);
    a.group.rotation.y += Math.abs(d) <= mx ? d : d > 0 ? mx : -mx;
  }
  function actorAimAt(actor, target, dt) {
    if (!actor || !target || !actor.group) return;
    // a jail actor keeps his position on the group (no .pos)
    const ap = actor.pos || actor.group.position, tp = target.pos || (target.group && target.group.position);
    if (!tp) return;
    actor._aimIntentT = GD.now();        // the prison pass reads this as "aiming"
    if (!actor.isPlayer && actor.armed) GD.trigger(actor, "fired", 3);
    const dx = tp.x - ap.x;
    const dz = tp.z - ap.z;
    if (dx * dx + dz * dz > 0.0001) {
      // A SHOOTER TURNS ONTO HIS MARK, HE DOES NOT SNAP. Most fire paths call
      // this with no dt (once per shot), and that was a full one-frame write
      // of the yaw onto the target while the mover turned the body back toward
      // where it walks on every frame between shots: the "looks right, looks
      // left" twitch of every armed body in a fight. Now it is a bounded turn
      // (7 rad/s, a fast human pivot) over one frame, shortest arc.
      const want = Math.atan2(dx, dz), cur = actor.group.rotation.y;
      let d = (want - cur) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
      const mx = 7 * (dt != null ? dt : 1 / 60);
      actor.group.rotation.y = cur + (Math.abs(d) <= mx ? d : (d > 0 ? mx : -mx));
    }
    const ch = actor.char;
    if (!ch || !ch.parts) return;
    // (lying, the whole hold tilts to the mark: levelGun)
    if (ch.pronePose) ch._lieAim = Math.max(-0.5, Math.min(0.7, ((tp.y || 0) + (target.aimY || 1) - (ap.y || 0) - 0.3) / Math.max(2, Math.hypot(dx, dz))));
    const prop = actor._weaponProp || syncActorWeapon(actor);
    /* THE ARM AS THE WALK HAD IT. The ready pose goes on here so the muzzle
       the shot leaves from (and combat.js's wall test from it) is the aimed
       one. A body whose gun the discipline then holds LOW this frame (a wall
       in the way, not on the mark yet) used to keep this raised arm anyway,
       for that frame only, since a pistol's low ready leaves the arm to the
       walk: every shot attempt from behind a wall popped the arm up and back
       (and animChar, when it ran after the shot path, eased down from the
       raised arm instead of from where the arm really was). The arm as it
       stood is kept here (first call of the frame) and poseList puts it back
       before it poses the gun low or blends it up: the shot path's pose
       never stays on a gun the discipline is not holding on the mark. */
    if (prop && actor._gd && !actor.isPlayer && ch.parts.ra && ch.parts.la) {
      const S = actor._preAim || (actor._preAim = newSnap());
      if (S.t !== CBZ.now) {
        snapArms(ch, prop, S); S.t = CBZ.now;
        // it is the walk's arm if the walk already posed it this frame, or if
        // the gun ended last frame all the way low (then the arm WAS the walk's)
        S.walk = ch._animAt === CBZ.now || !(actor._gd.aimW > 0);
      }
    }
    setReadyPose(ch, prop);
  }

  // hold the gun FORWARD at chest height (not dangling at the hip). The right arm
  // swings up to roughly horizontal so the muzzle reads as "weapon ready".
  // mirror the PLAYER's known-good forward-aim arm pose (fpsmode third-person)
  // so NPC guns point forward at chest height — not at the hip, not up at the sky.
  function setReadyPose(ch, prop) {
    if (!ch || !ch.parts) return;
    const ud = prop && prop.userData ? prop.userData : {};
    // A FIREARM: both hands on it, solved for this body and this gun
    // (CBZ.gunHold.ready — shouldered and bladed for a long gun, a two-hand
    // isosceles for a pistol, the off hand free on a one-handed taser).
    if (prop && prop.visible && !ud.weaponMelee && GH.ready(ch, prop, true)) return;
    /* SOMETHING TO HIT OR STAB WITH is not presented like a pistol at the end of a
       straight arm: a club is cocked by the shoulder, a blade waits back at the hip. */
    if (ud.weaponMelee && ch.parts.ra) {
      const ra = ch.parts.ra, thrust = ud.weaponId === "knife" || ud.weaponId === "shank";
      ra.rotation.set(thrust ? 0.36 : -0.42, 0, thrust ? -0.24 : -0.40); ra.position.z = 0;
      if (ra.userData.low) ra.userData.low.rotation.set(thrust ? -1.45 : -1.95, 0, 0);
      return;
    }
    // Anything the solve cannot take (a rig without hands) keeps the
    // old fixed forward pose.
    const slot = ud.weaponSlot || "pistol";
    const longGun = slot === "long" || slot === "rifle" || slot === "auto";
    const hold = ud.weaponHold || {};
    const heavy = Math.max(0, Math.min(1, hold.heavy || 0));
    const support = Math.max(0, Math.min(0.5, hold.support || 0));
    const shoulder = hold.stance === "shoulder";
    const elbow = function (part, angle) {
      const low = part && part.userData && part.userData.low;
      if (low) low.rotation.x = angle;
    };
    // gun arm raised to ~horizontal-forward, NO y/z twist (twist was throwing the
    // muzzle off). With the prop's +π/2 mount this points the barrel forward.
    if (ch.parts.ra) {
      ch.parts.ra.rotation.set((longGun ? -1.54 : -1.50) + heavy * 0.10, longGun ? 0.12 : 0.18, longGun ? 0.30 : 0.34);
      ch.parts.ra.position.z = 0.14;
      elbow(ch.parts.ra, shoulder ? -0.28 : (longGun ? -0.10 - heavy * 0.12 : -0.16));
    }
    // A long gun is a two-hand object: the left hand forward by the weapon's
    // own support measurement (a shoulder launcher close to the receiver). A
    // handgun is one hand (CBZ.holds): the off arm is left to the walk.
    if (ch.parts.la && CBZ.holds.hands(prop || ud.weaponId, IN_WORLD) >= 2) {
      ch.parts.la.rotation.set(
        (shoulder ? -1.38 : -1.55) - heavy * 0.10,
        shoulder ? -0.18 : -0.34 - heavy * 0.08,
        shoulder ? -0.34 : -0.42 - support * 0.18
      );
      ch.parts.la.position.z = (shoulder ? 0.16 : 0.24) + support * 0.5;
      elbow(ch.parts.la, shoulder ? -0.48 : -0.72 - heavy * 0.26);
    }
  }

  /* ==== CBZ.gunDiscipline — A GUN COMES OUT FOR A REASON =====================
     Owner (2026-10-08): "Security guards and everyone with guns pulls guns out
     randomly." Measured on main (tools/npc-intent-check.mjs, calm street): 90%
     of every armed body's time was spent with the gun IN THE HAND in the
     chest-high ready pose. Nobody drew "randomly": they never holstered. This
     pass (poseList) showed the gun of anything with .armed, the spawn sync put
     it in the hand, and the only stows were per-shot / per-LOS-probe flips
     (police hideOccludedGuns every 0.12 s on c.sees, combat.js lowerGun on
     every walled-off muzzle) that made the guns that WERE out blink in and
     out of the hand.

     THE DRILL (how real security carries):
       0 holstered   on the belt / slung. Patrol, post, crowd, a gun in view.
       1 watch       something is wrong: he looks, the hand is not on it yet.
       2 drawn       low ready: the gun in the hand, muzzle down.
       3 aimed       on a mark: the ready pose (only while actually firing or
                     holding a seen target).
     A gun comes out only on a REAL trigger, by name (the ring logs it):
       fired        he is shooting (actorAimAt / actorMuzzle)        draw now
       shot-at      rounds came at him                               draw now
       aimed-at     a gun is pointed at him or his ward              draw now
       target       a cop holding a seen, wanted suspect             draw now
       order        the call is in (SWAT, a roadblock, a stop)       draw now
       ward         his principal is under attack                    draw now
       post         a roadblock officer on the wall                  draw now
       assault / armed-threat / shots-near / hunt
                    held for SUSTAIN (0.35-0.7 s, per person) first: a
                    one-frame threat is a look, never a draw.
     HYSTERESIS: once drawn it stays drawn HOLD (7-11 s, per person) past the
     last trigger and at least 4 s in all, then goes back DELIBERATELY.
     Watching decays after 3 s quiet. Nothing here can flip twice in a second.
     Who it governs: every armed non-player body in city mode (city poseList
     ticks it for every armed ped and cop). Other games keep their own scripted
     draws (a taser in the jail, a warlord battle) until they adopt it.
     ========================================================================= */
  const GD = (function () {
    const LV = { fired: 3, "shot-at": 3, "aimed-at": 3, target: 3, order: 2, ward: 3,
      assault: 2, "armed-threat": 2, "shots-near": 2, hunt: 2, post: 2 };
    const NOW = { fired: 1, "shot-at": 1, "aimed-at": 1, target: 1, order: 1, ward: 1, post: 1 };
    const RING_N = 256, ring = [];
    const counts = { draw: 0, holster: 0, watch: 0, byWhy: {} };
    let T = 0, seq = 0;
    function h01(r, salt) { let x = (r.id * 2654435761 + salt) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; }
    function rec(a) {
      let r = a._gd;
      if (!r) {
        r = a._gd = { id: ++seq, lv: 0, why: "", trigT: -1e9, trigLv: 0, trigWhy: "", watchT: 0, holdUntil: 0,
          outAt: -1e9, aimT: -1e9, quietT: 0, downT: -1e9 };
        r.sustain = 0.35 + h01(r, 0x51) * 0.35;
        r.hold = 7 + h01(r, 0x7B) * 4;
      }
      return r;
    }
    function log(a, kind, why) {
      const e = { t: +T.toFixed(2), kind: kind, why: why || "", who: (a && (a.name || a.job || a.kind)) || "?", job: (a && a.job) || "", ak: (a && a.kind) || "" };
      if (ring.length >= RING_N) ring.shift();
      ring.push(e);
      counts[kind] = (counts[kind] || 0) + 1;
      if (kind === "draw") counts.byWhy[why] = (counts.byWhy[why] || 0) + 1;
    }
    function draw(a, r, why) {
      r.lv = 2; r.why = why; r.outAt = T; r.watchT = 0;
      r.holdUntil = Math.max(r.holdUntil, T + r.hold);
      log(a, "draw", why);
    }
    /* HANDS ALREADY FULL. A body wearing `_carries` (city/warroom.js: the
       military aide with the nuclear football) is not a shooter: no threat,
       no ward, no grudge draws his gun. Only a real need frees his hands, an
       order to attack or his own shooting, and then the carried thing is SET
       DOWN first (its owner's release()) — the gun never comes out into a
       hand that is holding something. */
    function exempt(a) { return !!(a && a._carries); }
    // a system NAMES why this body should have his gun out
    function trigger(a, why, lv) {
      if (!a || a.dead || a.isPlayer) return;
      // THE PRESIDENT'S OWN PEOPLE (_stateStaff: cabinet officers, staff,
      // senators, stamped where city/presidency.js, president_staff.js,
      // president_office.js and politics.js post them) never draw. A minister
      // turns a gun on the President only in a real, announced coup, and the
      // system running that coup says so by stamping _coup on him.
      if (a._stateStaff && !a._coup) return;
      if (a._carries) {
        if (why !== "order" && why !== "fired") return;
        const c = a._carries;
        if (typeof c.release === "function") { try { c.release(why); } catch (e) {} }
        if (a._carries === c) a._carries = null;
      }
      const r = rec(a);
      lv = lv || LV[why] || 2;
      // STOOD DOWN by an order (npcDrawReason(a, null)): for a few seconds
      // only a gun actually in play (fired / shot at / aimed at) brings it
      // back; a lingering grudge or a hunt does not overrule the order.
      if (T - r.downT < 4 && lv < 3 && why !== "order") return;
      r.asks = (r.asks || 0) + 1;
      if (r.trigT !== T || lv > r.trigLv) { r.trigLv = lv; r.trigWhy = why; }
      r.trigT = T;
      if (lv >= 3) r.aimT = T;
      if (r.lv < 2 && (NOW[why] || lv >= 3)) draw(a, r, why);
      if (r.lv >= 2) r.holdUntil = Math.max(r.holdUntil, T + r.hold);
    }
    /* AN ORDER IS A STANDING REASON. city/orders.js (the President's attack
       order) stamps a._drawWhy = { why: "order", by, target } and calls
       CBZ.npcDrawReason(a, "order", target); Stand down calls it with null.
       This is the ONE owner of that hook: the order keeps the gun out for as
       long as it stands, and a stand-down puts it on the belt deliberately,
       now, with no second "gun away" flag anywhere else. */
    function reason(a, why, target) {
      if (!a || a.isPlayer) return;
      const r = rec(a);
      if (why) { trigger(a, why); return; }
      if (a._drawWhy) a._drawWhy = null;
      if (a._detWhy) a._detWhy = null;          // the detail brain's "ward" reason goes with it
      r.downT = T; r.trigT = -1e9; r.watchT = 0;
      if (r.lv >= 2) log(a, "holster", "stand-down");
      r.lv = 0; r.holdUntil = 0; r.why = "";
    }
    /* the triggers a body's own state already states (city peds and cops);
       anything else arrives through trigger() from the system that knows */
    function sense(a) {
      const dw = a._drawWhy;
      if (dw && dw.why && !(dw.target && dw.target.dead)) trigger(a, dw.why);
      // squared up in a stand-off (a gun levelled at him, a brain's "aim"
      // posture, the ladder's draw): the gun he levels back is in his hand
      if (a.poseAimBack) trigger(a, "aimed-at");
      // one of those who take the President's house (city/president_storm.js): it is in his hand from the moment he has it
      if (a._netOut) trigger(a, "order", 2);      // (on the host's page it is in his hand: net/networld.js)
      if (a._stormer) trigger(a, "order", 2);
      const g = CBZ.game || {};
      const stars = g.wanted | 0;
      if (a.kind === "cop" || a.swat) {
        if (a.swat) trigger(a, "order", 2);
        const t = a.curTarget || a.npcTarget;
        const onMark = !!(a.sees && !a._gunLowered);
        if (t && !t.dead && (stars >= 1 || a.npcTarget)) trigger(a, onMark ? "target" : "hunt", onMark ? 3 : 2);
        else if (stars >= 1 && (a.searchT || 0) > 0) trigger(a, "hunt", 2);
        const post = a._post;
        if (post && post.kind === "roadblock") trigger(a, "post", 2);
        if (a.gunstop) trigger(a, "order", 2);
      }
      const r = a.rage;
      if (r && !r.dead && r.pos && a.state === "fight") {
        const dx = r.pos.x - a.pos.x, dz = r.pos.z - a.pos.z, d2 = dx * dx + dz * dz;
        /* A FIGHTER WHO SEES HIS MAN HOLDS THE GUN ON HIM, like an officer on
           a seen suspect ("target" above). On "assault" alone the aim lived
           only 1.6 s past each shot, so a gunman between bursts (the shooter
           token is somebody else's, a peek, a reposition) dropped to low
           ready and threw the gun back up on the next round: the arm pumping
           up and down through a whole firefight. `sees` is combat_iq's LOS
           (aiTactics.updateLOS); a sprint to new cover still carries low. */
        const onMark = a.sees === true && !a._gunLowered && d2 < 45 * 45 && !((a.speed || 0) > 3.2);
        if (d2 < 60 * 60) trigger(a, onMark ? "target" : "assault", onMark ? 3 : 2);
      }
    }
    function tick(a, dt) {
      const r = rec(a);
      if (a._carries || (a._stateStaff && !a._coup)) {   // put away: hands full / one of the President's people
        if (r.lv >= 2) log(a, "holster", "carrying");
        r.lv = 0; r.watchT = 0; r.holdUntil = 0; r.why = ""; r.trigT = -1e9;
        return r;
      }
      const live = r.trigT >= T - 0.3;
      if (live) {
        r.quietT = 0;
        if (r.lv < 2) {
          if (r.lv === 0) { r.lv = 1; log(a, "watch", r.trigWhy); }
          r.watchT += dt;
          if (r.watchT >= r.sustain) draw(a, r, r.trigWhy);
        }
        if (r.lv >= 2) r.holdUntil = Math.max(r.holdUntil, T + r.hold);
      } else {
        r.quietT += dt;
        if (r.lv === 1) { r.watchT = Math.max(0, r.watchT - dt * 0.5); if (r.quietT > 3) { r.lv = 0; r.watchT = 0; } }
        else if (r.lv >= 2 && T >= r.holdUntil && T - r.outAt >= 4) {
          r.lv = 0; r.watchT = 0; log(a, "holster", r.why); r.why = "";
        }
      }
      return r;
    }
    /* ONE SIDE. A body's own side never reads as his threat: the President's
       detail, the Mansion's posts, the motorcade, the soldiers and police
       standing for him, a hired detail, a power ring. Their guns coming out
       for an order is not "an armed man" to the agent beside them; without
       this, drawn guns seeing each other restarted every HOLD (7-11 s). */
    function side(a) {
      if (!a) return null;
      if (a._protUnit || a._presPublic || a._occupySrc === "motorcade" || a._presRaid) return "state";
      if (a.organization === "state" || a.organization === "military" || a.kind === "cop" || a.swat) return "state";
      if (a._powerOf) return "power:" + (a._powerOf.id != null ? a._powerOf.id : "x");
      if (a._vipGuard) return "vip";
      return null;
    }
    function sameSide(a, b) {
      if (!a || !b || a === b) return a === b && !!a;
      const sa = side(a);
      return !!sa && sa === side(b);
    }
    function drawn(a) { return !!(a && a._gd && a._gd.lv >= 2); }
    function aiming(a) {
      const r = a && a._gd;
      return !!(r && r.lv >= 2 && T - r.aimT < 1.6 && !a._gunLowered && !a._losBlocked && !(a._muzzleDown > CBZ.now));
    }
    // how far up his gun is (poseList's blend, 0 low .. 1 on the mark); null
    // when the city pose pass has not posed this body lately (culled, far on a
    // phone, another game): nothing may wait on a blend that is not running
    function raised(a) {
      const r = a && a._gd;
      if (!r || r.aimW == null || !(T - (r.poseT || -1e9) < 0.25)) return null;
      return r.aimW;
    }
    // the taser is back and nothing else asked for a gun: his hands are empty (taserfx.js)
    function stand(a) { const r = a && a._gd; if (!r) return; r.lv = 0; r.holdUntil = 0; r.trigT = -1e9; r.aimT = -1e9; r.watchT = 0; r.why = ""; r.wasOut = false; r.stowT = r.hipT = null; }
    // police.js puts a gun on the belt only once the discipline has stood down
    function mayHolster(a) { const r = a && a._gd; return !r || r.lv < 2; }
    function clock(dt) { T += dt; }
    function audit() {
      const out = { t: +T.toFixed(1), draws: counts.draw || 0, holsters: counts.holster || 0, watches: counts.watch || 0,
        byWhy: Object.assign({}, counts.byWhy), out: 0, watching: 0 };
      const L = [CBZ.cityPeds, CBZ.cityCops];
      for (let k = 0; k < L.length; k++) {
        const A = L[k] || [];
        for (let i = 0; i < A.length; i++) { const r = A[i] && A[i]._gd; if (!r || A[i].dead) continue; if (r.lv >= 2) out.out++; else if (r.lv === 1) out.watching++; }
      }
      return out;
    }
    return { trigger, reason, sense, tick, drawn, aiming, raised, mayHolster, stand, clock, audit, rec, exempt, sameSide,
      log: function () { return ring.slice(); }, LV: LV, now: function () { return T; } };
  })();
  CBZ.gunDiscipline = GD;
  CBZ.npcDrawReason = GD.reason;
  if (CBZ.onUpdate) CBZ.onUpdate(35.5, function (dt) { GD.clock(dt); });

  /* THE LOW READY of an NPC: the gun in the hand, the muzzle down. A long gun
     takes the shared two-hand low-ready solve (CBZ.gunHold.lowReady, the
     player's own carry); a handgun rides the hanging hand, closed on the grip
     (CBZ.holds: one hand in third person). */
  function setLowReady(a, prop) {
    const ch = a.char;
    if (!ch || !prop) return;
    if (prop.userData.fist) { gripHand(a, prop); return; }        // (it hangs in his hand, and goes with the walk)
    if (CBZ.holds.hands(prop, IN_WORLD) >= 2) {
      let ok = false;
      // (folded down behind something the muzzle goes up past his face: down is into the floor)
      try { ok = (ch._sDuck > 0.5 && GH.carry(ch, prop, "duck")) || GH.lowReady(ch, prop) || !!prop.userData._low; } catch (e) { ok = false; }
      if (!ok) setReadyPose(ch, prop);
      return;
    }
    if (ch.setHandPose && !(prop.userData && prop.userData.weaponMelee)) ch.setHandPose("r", "pistol");
  }

  // every frame (AFTER the walk animation), force any actor whose gun is OUT
  // to carry it in the ready pose so it never droops to the hip while standing
  // or walking. "Out" respects intent: holstered/lowered/hidden actors are
  // skipped (and kept stowed) so escalation cues and wall-stows actually read.
  // (a phone: an armed body not drawn and past FAR_D of the eye runs the
  // discipline one frame in four on the time it banked; nothing of it shows)
  const FAR_D2 = 100 * 100;
  let _awFrame = 0;
  function poseList(list, dt0) {
    if (!list) return;
    const phone = !!CBZ.isMobileDevice && CBZ.CONFIG.PHONE_AW_STRIDE !== false, cam = CBZ.camera && CBZ.camera.position;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a || a.dead || a._parked || (a.ko > 0) || a._taserHand) continue;      // (taserfx.js has his hands)
      if ((a._restW > 0 || a._gripOn) && !a.culled) { if (a.armed) a._gripOn = false; else if (rest(a, a._restW || 0)) continue; }
      if (!a.armed && !(a._gd && a._gd.stowT != null)) continue;
      // A culled ped's group is out of the scene (city/peds.js removes it);
      // posing arms nobody can see is a walk over ~700 actors for nothing.
      if (a.culled) continue;
      let dt = dt0;
      if (phone && cam && a.pos && a.group && (a.group.visible === false || a._outN > 8)) {      // (_outN: out of the picture, entities/pedinstance.js)
        const fx = a.pos.x - cam.x, fz = a.pos.z - cam.z;
        if (fx * fx + fz * fz > (a._outN > 8 ? 30 * 30 : FAR_D2)) {
          a._awBank = (a._awBank || 0) + dt0;
          if (((i + _awFrame) & 3) !== 0) continue;
          dt = a._awBank;
        }
      }
      a._awBank = 0;
      // character.js owns every limb during a vault/mantle. A late gun-ready
      // overwrite would pin one arm forward and erase the hand plant/grab that
      // makes the obstacle contact physically readable.
      if (a._traversal || (a.char && a.char.traversePose)) continue;
      if (a.surrender || (a.surrenderT || 0) > 0 || (a.char && (a.char.surrender || a.char.handsUp))) continue;
      pivot(a, dt);
      // INTENT FLAGS BEAT THE SELF-HEAL: _holstered (canonical, CBZ.actorHolster),
      // _gunLowered (police gun-stop challenge / combat.js walled-off stow) and
      // _gunHidden (occlusion hide) are deliberate "armed but gun away" states.
      // Force-re-showing here every frame was exactly what defeated them — a
      // challenge never read as a lowered muzzle and stowed guns popped back
      // through walls. Enforce the hide (visibility flip only — prop stays on
      // its socket) and leave the arms free for the owning system / reactions.
      // (_gunLowered is the CHALLENGE stance and combat.js's walled-off
      // shooter: drawn, muzzle down. It no longer hides the gun; GD.aiming()
      // reads it and the body carries at low ready below.)
      if (a._holstered || a._gunHidden) {
        if (a._weaponProp && a._weaponProp.visible) a._weaponProp.visible = false;
        gripHand(a, null);
        continue;
      }
      // Skip ONLY a genuinely ragdolling body (down / airborne / held). Do NOT use
      // CBZ.body.busy() here: in city it was widened to report ANY body still
      // slightly pitched (rotation.x>0.04) as busy — which would steal the gun-
      // ready pose from a shooter that merely has a tiny lean, leaving its arm
      // (and gun) dangling at the hip and the shots reading as "from the chest".
      const ph = a._phys;
      if (ph && (ph.down > 0 || ph.air || ph.heldBy)) continue;
      // THE DISCIPLINE DECIDES (CBZ.gunDiscipline above): holstered unless a
      // named trigger drew it, low ready while drawn, the ready pose only on a
      // mark. Holstering is a visibility flip (the prop stays on its socket).
      GD.sense(a);
      const r = GD.tick(a, dt);
      const ch = a.char;
      if (r.lv < 2) {
        r.aimW = 0; r.hipT = null; if (r.stowT == null) r.reachT = 0;
        // it goes back into the holster, by hand
        if (r.wasOut) { r.wasOut = false; r.stowT = a._weaponProp && a._weaponProp.visible && (a._outN || 0) <= 8 && hipSeat(a, a._weaponProp) ? 0 : null; if (r.stowT == null) giveHang(a, true); }
        if (r.stowT != null) {
          if (!mayStow(a, r, dt)) continue;
          r.stowT += dt;
          if (toHip(a, a._weaponProp, r.stowT, function () { setLowReady(a, a._weaponProp); })) continue;
          r.stowT = null; giveHang(a, true); if (!a.armed) { a._weaponProp.visible = false; gripHand(a, null); continue; }
        }
        // back on the belt: he takes up the stance he was posted in again
        if (r.heldPose) { if (ch && !ch.pose) ch.pose = r.heldPose; r.heldPose = null; }
        if (a._weaponProp && a._weaponProp.visible) a._weaponProp.visible = false;
        gripHand(a, null);
        continue;
      }
      /* A DRAWN GUN UNFOLDS THE ARMS. A posted guard stands in a held pose
         (occupy.js posts security, soldiers, agents and bouncers with
         "foldarms"; animChar applies it whenever he is not walking). A pistol
         at low ready leaves the arm to the animation, so a guard who stopped
         in a fight folded his gun arm across his chest, the walk swung it
         back out the moment he moved, and the fold snapped it in again when
         he stopped: the gun hand jumping 30-70 cm a frame. A man with his gun
         out is not standing with his arms folded: the held pose is put aside
         while it is out and taken up again when it goes away. */
      if (ch && ch.pose && CBZ.charPoses && CBZ.charPoses[ch.pose]) { r.heldPose = ch.pose; ch.pose = null; }
      // ATTACH + show the drawn gun right here if it isn't already (self-heal):
      // syncActorWeapon early-returns when the prop is already attached with
      // the right id, only rebuilding when the weapon changed.
      const fresh = !r.wasOut;
      if (fresh && !mayReach(a, r, dt)) continue;
      if (fresh) { r.wasOut = true; r.hipT = 0; }
      const prop = syncActorWeaponProp(a);
      if (!prop) continue;
      if (fresh && ch && ch.parts && ch.parts.ra && ch.parts.la) { if (r.stowT == null) keepHang(a, prop); r.stowT = null; }      // (before the hold has touched them)
      drilledHold(a, prop); if (r.hipT == null) gripHand(a, prop);
      if (r.hipT != null) {
        r.hipT += dt; r.aimW = 0; r.lv0 = r.outAt; r.poseT = GD.now();
        const up = GD.aiming(a);
        if ((a._outN || 0) <= 8 && fromHip(a, prop, r.hipT, function () { if (up) aimEnd(a, prop); else setLowReady(a, prop); })) continue;
        r.aimW = up ? 1 : 0; r.hipT = null; prop.visible = true;
      }
      // (a blow and the fighting stance have his arms: entities/meleeposes.js)
      raiseOrLower(a, r, prop, GD.aiming(a) && !(prop.userData.weaponMelee && (ch._mK > 0.05 || ch.punchT > 0)), dt);
      bipodFromPosture(a, prop, dt);
    }
  }
  /* THE GUN COMES UP, IT DOES NOT TELEPORT. Low ready (the gun in the hanging
     hand, muzzle down) and the ready pose (both hands up on the mark) were two
     hard-set poses picked fresh each frame, so every change of the aim reason
     moved the gun hand 50-75 cm in a single frame: a fighter's arm snapping up
     and down through a firefight. A person brings a pistol from the leg to the
     eye in about a sixth of a second and lowers it a little slower. So each
     body carries how far up his gun is (r.aimW, 0 low .. 1 on the mark) and the
     arms are a blend of the two poses he is between, every joint the ready
     solve writes taken from where the low ready had it toward where the aim
     puts it. The aim end is the PITCHED ready (city/combat.js keeps the
     elevation onto the target in a._aimElevCur and owns the arm once the gun
     is fully up), so a gun lowering off a man on a balcony comes down from
     where it pointed, not from flat. */
  const RAISE_S = 0.16, LOWER_S = 0.32;
  function newSnap() {
    return {
      raQ: new THREE.Quaternion(), raP: new THREE.Vector3(), raLQ: new THREE.Quaternion(),
      laQ: new THREE.Quaternion(), laP: new THREE.Vector3(), laLQ: new THREE.Quaternion(),
      hrQ: new THREE.Quaternion(), hrP: new THREE.Vector3(), hlQ: new THREE.Quaternion(), hlP: new THREE.Vector3(),
      pQ: new THREE.Quaternion(), pP: new THREE.Vector3(), bodyY: 0, t: -1,
    };
  }
  /* OUT OF THE HOLSTER, AND BACK INTO IT. A drawn pistol was in his hand the frame
     somebody decided it should be, and gone again the same way. Now the hand goes to
     the grip where it stands on his belt (the gun he takes hold of is the one that is
     seen there), clears it, and only then does it come up; put away, he looks for the
     holster with the muzzle down, and the hand leaves it there. */
  const DRAW = { reach: 0.17, up: 0.25, stow: 0.42, back: 0.26, up2: 0.36 };          // (up2: with both hands, past the breastbone)
  const _snW = newSnap(), _snH = newSnap(), _snM = newSnap(), ease = (w) => { w = Math.max(0, Math.min(1, w)); return w * w * (3 - 2 * w); };
  function hipSeat(a, prop) {
    const K = CBZ.dutyKit, id = prop && prop.userData.weaponId, ch = a && a.char;
    if (!K || !K.seat || !ch || !id || prop.userData.weaponMelee || ch.sitting || ch.pronePose) return null;
    const g = K.seat(ch, "gun"), t = K.seat(ch, "taser");
    return g && g.id === id ? g : t && t.id === id ? t : null;
  }
  /* HIS ARMS AS THEY HUNG. The walk eases an arm by its swing alone: the turn a hold puts
     in the shoulder, the wrist and the forearm it leaves where it finds it, so a man who
     put his gun away stood about with his elbows out and a palm to the front. They are
     kept as they were before the gun, and given back. */
  function keepHang(a, prop) {
    const S = a._hang || (a._hang = newSnap()), P = a.char.parts;
    snapArms(a.char, prop, S);
    for (const q of [[P.ra, S.raQ], [P.la, S.laQ]]) { const e = q[0].rotation; _hangE.set(e.x * 0.25, 0, e.z); q[1].setFromEuler(_hangE); }
    S.lowR = P.ra.userData.low ? P.ra.userData.low.rotation.clone() : null; S.lowL = P.la.userData.low ? P.la.userData.low.rotation.clone() : null;
  }
  const _hangE = new THREE.Euler();
  function giveHang(a, right) {
    const S = a._hang, ch = a.char, P = ch && ch.parts; if (!S || !P) return;
    const hr = capOf(P.ra), hl = capOf(P.la);
    P.la.quaternion.copy(S.laQ); P.la.position.copy(S.laP); if (S.lowL) P.la.userData.low.rotation.copy(S.lowL);
    if (hl) { hl.quaternion.copy(S.hlQ); hl.position.copy(S.hlP); }
    if (ch.setHandPose) ch.setHandPose("l", "relaxed");
    if (!right) return;
    P.ra.quaternion.copy(S.raQ); P.ra.position.copy(S.raP); if (S.lowR) P.ra.userData.low.rotation.copy(S.lowR);
    if (hr) { hr.quaternion.copy(S.hrQ); hr.position.copy(S.hrP); }
    if (ch.setHandPose) ch.setHandPose("r", "relaxed");
  }
  /* TWO HANDS, ONE PATH. A pistol was drawn by turning every joint from where it hung to where it aims: the forearms
     crossed, the gun tumbled over his arm and the off hand came down on top of the slide. It is the GUN that has a way
     to go (out of the holster, to the breastbone, out to the eye) and the arms go with it, both solved to it every frame.
     u 0: in the holster, the off hand on his chest; 1: as to() holds it. Backwards it is the way home.
     (Called with the arms at the holster, and _snH that pose.) */
  const _dpA = new THREE.Vector3(), _dpB = new THREE.Vector3(), _dpC = new THREE.Vector3(), _dpP = new THREE.Vector3(), _dqA = new THREE.Quaternion(), _dqB = new THREE.Quaternion(), _dqC = new THREE.Quaternion(), _snF = newSnap();
  const _e0R = new THREE.Vector3(), _e0L = new THREE.Vector3(), _e2R = new THREE.Vector3(), _e2L = new THREE.Vector3(), _e1 = new THREE.Vector3(), _eR = new THREE.Vector3(), _eL = new THREE.Vector3(), _dn = new THREE.Vector3();
  const elbow = (part, out) => out.copy(part.userData.low.position).applyQuaternion(part.quaternion).add(part.position);
  const curve = (o, a, b, c, u) => { const v = 1 - u, uv = u * v; return o.set(0, 0, 0).addScaledVector(a, v * v - uv).addScaledVector(b, 4 * uv).addScaledVector(c, u * u - uv); };
  function drawPath(ch, prop, u, to) {
    const ra = ch.parts.ra, la = ch.parts.la; GH.gripAt(ch, prop, _dpA, _dqA); elbow(ra, _e0R); elbow(la, _e0L);
    to(); snapArms(ch, prop, _snM); elbow(ra, _e2R); elbow(la, _e2L); GH.gripAt(ch, prop, _dpC, _dqC);
    const y0 = _snH.bodyY, y1 = _snM.bodyY; if (ch.body) ch.body.rotation.y = y0 + (y1 - y0) * u;
    GH.tuckAt(ch, _dpC, _dpB, _dqB);
    // (through all three: the middle one is where the curve is half way)
    curve(_dpP, _dpA, _dpB, _dpC, u);
    ra.position.lerpVectors(_snH.raP, _snM.raP, u); la.position.lerpVectors(_snH.laP, _snM.laP, u);
    curve(_eR, _e0R, _e1.copy(ra.position).add(_dn.set(-0.05, -0.36, -0.10)), _e2R, u); curve(_eL, _e0L, _e1.copy(la.position).add(_dn.set(0.10, -0.36, -0.06)), _e2L, u);
    if (u < 0.5) _dqA.slerp(_dqB, ease(u * 2)); else _dqA.copy(_dqB).slerp(_dqC, ease(u * 2 - 1));
    if (!GH.poled(ch, prop, _dpP, _dqA, _eR, _eL)) return false;
    if (u < 0.5) mixArms(ch, prop, 1, _snH, ease(u / 0.48));                                              // the off hand leaves his chest for the gun
    if (u < 0.2) mixArms(ch, prop, ease(u / 0.2), _snH, 1);
    if (u > 0.7) { snapArms(ch, prop, _snF); mixArms(ch, prop, 0, _snM); mixArms(ch, prop, ease((u - 0.7) / 0.3), _snF); }          // and into the hold itself
    return true;
  }
  // t s into the draw; to(): poses the arms where the gun is going. False when it is over (or he has no holster for it)
  function fromHip(a, prop, t, to) {
    const ch = a.char, both = GH.paired(prop), up = both ? DRAW.up2 : DRAW.up, s = t < DRAW.reach + up ? hipSeat(a, prop) : null;
    if (!s) return false;
    const out = t >= DRAW.reach;
    prop.visible = out;
    snapArms(ch, prop, _snW);
    if (!GH.hipHold(ch, prop, s)) { prop.visible = true; return false; }
    if (both) GH.chest(ch);
    if (!out) { mixArms(ch, prop, ease(t / DRAW.reach), _snW); if (t < DRAW.reach * 0.7 && ch.setHandPose) ch.setHandPose("r", "relaxed"); return true; }
    const w = (t - DRAW.reach) / up;
    snapArms(ch, prop, _snH);
    if (both && drawPath(ch, prop, ease(w), to)) return true;
    to(); mixArms(ch, prop, ease(w), _snH);
    return true;
  }
  // t s into putting it away; from(): the arms as they held it
  function toHip(a, prop, t, from) {
    const ch = a.char, s = t < DRAW.stow + DRAW.back ? hipSeat(a, prop) : null;
    if (!s) return false;
    const inHand = t < DRAW.stow;
    const both = GH.paired(prop), off = () => { if (!both || !GH.chest(ch)) giveHang(a, false); };          // (the off hand waits on his chest)
    prop.visible = inHand;
    if (inHand) {
      if (both) { const by = ch.body ? ch.body.rotation.y : 0; GH.hipHold(ch, prop, s); off(); snapArms(ch, prop, _snH); _snH.bodyY = by; if (drawPath(ch, prop, 1 - ease(t / DRAW.stow), from)) return true; }
      from(); snapArms(ch, prop, _snH);
      off(); GH.hipHold(ch, prop, s); mixArms(ch, prop, ease(t / DRAW.stow), _snH);
    } else {
      GH.hipHold(ch, prop, s); off(); snapArms(ch, prop, _snH);
      giveHang(a, true); mixArms(ch, prop, ease((t - DRAW.stow) / DRAW.back), _snH);
    }
    return true;
  }
  /* His hand on the gun where it hangs, and nothing drawn (w 0..1): the first thing an officer says without a word.
     a._restW is how far it is there (whoever has his body sets it); poseList lays it on, after his legs. At 0 his arm is his own. */
  function rest(a, w) {
    const ch = a && a.char; if (!ch || !ch.parts) return false;
    if (!(w > 0)) { if (a._gripOn) { a._gripOn = false; giveHang(a, true); if (ch.setHandPose) ch.setHandPose("r", "relaxed"); } return false; }
    let prop = a._weaponProp;
    if (!prop || prop.userData.weaponId === "taser") {
      const wp = a.weapon; if (!wp || wp === "Taser") a.weapon = a._beltGun || "Pistol";
      prop = syncActorWeaponProp(a, true); a.weapon = wp || a.weapon;
    }
    const s = prop && hipSeat(a, prop); if (!s) return false;
    if (!a._gripOn) { a._gripOn = true; keepHang(a, prop); }
    const H = a._hang, ra = ch.parts.ra, hr = capOf(ra);                 // (his other arm goes on with the walk)
    ra.quaternion.copy(H.raQ); ra.position.copy(H.raP); if (H.lowR) ra.userData.low.rotation.copy(H.lowR);
    if (hr) { hr.quaternion.copy(H.hrQ); hr.position.copy(H.hrP); }
    snapArms(ch, prop, _snW);
    if (GH.hipHold(ch, prop, s)) mixArms(ch, prop, ease(w), _snW);
    prop.visible = false;
    return true;
  }
  CBZ.gunDraw = { S: DRAW, fromHip, toHip, has: hipSeat, keepHang, giveHang };
  const _sn = newSnap();
  const _snT = new THREE.Quaternion();
  function capOf(part) { const c = part && part.userData && part.userData.cap; return c && c.userData && c.userData.fit ? c : null; }
  function snapArms(ch, prop, S) {
    S = S || _sn;
    const P = ch.parts, hr = capOf(P.ra), hl = capOf(P.la);
    S.raQ.copy(P.ra.quaternion); S.raP.copy(P.ra.position); S.raLQ.copy(P.ra.userData.low ? P.ra.userData.low.quaternion : P.ra.quaternion);
    S.laQ.copy(P.la.quaternion); S.laP.copy(P.la.position); S.laLQ.copy(P.la.userData.low ? P.la.userData.low.quaternion : P.la.quaternion);
    if (hr) { S.hrQ.copy(hr.quaternion); S.hrP.copy(hr.position); }
    if (hl) { S.hlQ.copy(hl.quaternion); S.hlP.copy(hl.position); }
    S.pQ.copy(prop.quaternion); S.pP.copy(prop.position);
    S.bodyY = ch.body ? ch.body.rotation.y : 0;
  }
  function mixQ(q, from, w) { _snT.copy(q); q.copy(from).slerp(_snT, w); }
  // (wl: the left arm's own share, when it is not the right one's)
  function mixArms(ch, prop, w, S, wl) {
    S = S || _sn; if (wl == null) wl = w;
    const P = ch.parts, hr = capOf(P.ra), hl = capOf(P.la);
    mixQ(P.ra.quaternion, S.raQ, w); P.ra.position.lerpVectors(S.raP, P.ra.position, w);
    if (P.ra.userData.low) mixQ(P.ra.userData.low.quaternion, S.raLQ, w);
    mixQ(P.la.quaternion, S.laQ, wl); P.la.position.lerpVectors(S.laP, P.la.position, wl);
    if (P.la.userData.low) mixQ(P.la.userData.low.quaternion, S.laLQ, wl);
    if (hr) { mixQ(hr.quaternion, S.hrQ, w); hr.position.lerpVectors(S.hrP, hr.position, w); }
    if (hl) { mixQ(hl.quaternion, S.hlQ, wl); hl.position.lerpVectors(S.hlP, hl.position, wl); }
    mixQ(prop.quaternion, S.pQ, w); prop.position.lerpVectors(S.pP, prop.position, w);
    if (ch.body) ch.body.rotation.y = S.bodyY + (ch.body.rotation.y - S.bodyY) * w;
  }
  // the aim end of the blend: the ready pose, pitched where combat.js has it
  function aimEnd(a, prop) {
    const e = a._aimElevCur || 0;
    if (e && GH.pitchNpc(a.char, prop, e)) return;
    setReadyPose(a.char, prop);
  }
  function raiseOrLower(a, r, prop, up, dt) {
    const ch = a.char;
    if (r.aimW == null || r.lv0 !== r.outAt) { r.aimW = 0; r.lv0 = r.outAt; }   // a fresh draw comes out low
    r.aimW = up ? Math.min(1, r.aimW + dt / RAISE_S) : Math.max(0, r.aimW - dt / LOWER_S);
    r.poseT = GD.now();
    const w = r.aimW;
    if (w >= 1) { aimEnd(a, prop); return; }
    // a shot path raised this arm for its muzzle test this frame (actorAimAt):
    // the low end is the arm as the walk had it, not that raised one
    const S0 = a._preAim;
    if (S0 && S0.t === CBZ.now && S0.walk && ch && ch.parts && ch.parts.ra && ch.parts.la) mixArms(ch, prop, 0, S0);
    setLowReady(a, prop);
    if (w <= 0 || !ch || !ch.parts || !ch.parts.ra || !ch.parts.la) return;
    snapArms(ch, prop);
    aimEnd(a, prop);
    mixArms(ch, prop, w * w * (3 - 2 * w));
  }
  // one body that is on none of these lists (somebody the host of a room moves), after his legs
  const _one = [null];
  CBZ.poseGun = function (a, dt) { _one[0] = a; poseList(_one, dt); _one[0] = null; };
  if (CBZ.onUpdate) CBZ.onUpdate(36, function (dt) {
    if (!CBZ.game || CBZ.game.mode !== "city") return;
    _awFrame++;
    const P = CBZ.player;
    if (P && P._aircraft && P.pos && P.pos.y > 110 && (_awFrame & 3) !== 0) return;
    poseList((CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds, dt);
    poseList(CBZ.cityCops, dt);
    poseList(CBZ.cityMedics, dt);
  });

  /* ---- THE PRISON'S LONG GUNS (CBZ.game.mode === "escape") -----------------
     Owner: "when handling big guns the AI holds it weird when walking around
     and when aiming." The pass above was city-only, so in the jail nothing
     posed an armed man's arms between the moments something asked him to aim:
     the walk cycle swung both arms with a rifle seated in one fist, and the
     aims that did happen (tower glass, aim-back stand-off) were the LEVEL
     ready pose at whatever height the target stood.

     Same driver, the prison's lists (CBZ.npcs, CBZ.guards: tower posts and
     the warden are in it). A jail actor is not under the gun discipline: a
     man in here holding a gun has it out. Only TWO-HANDED guns are posed
     here; a handgun / taser / shank keeps the paths it already has
     (guards.js sidearm gunfight, taserfx, prisonshanks).

       walking / standing  -> GH.lowReady: both hands on it, muzzle down, the
                              arms do not swing (written after animChar).
       aiming              -> GH.pitchNpc onto the mark: stock in the shoulder,
                              off hand on the handguard, barrel pitched at his
                              chest (a tower shooting down, a con on a stair).

     "Aiming" is an intent other systems already express: poseAimBack
     (brain_prison.js setPose "aim", intimidate.js's stand-off) or a call to
     CBZ.actorReadyPose / CBZ.actorAimAt in the last 0.4 s (guards.js,
     towerwatch.js aimUp, prisonwarden.js). Runs at 41.7: after every jail
     updater that calls animChar (guards 20, npcs 22, brain 22.5, warden /
     door watch / postures 41.5), before reactions.js (89), which now leaves
     an arm this pass owns alone (CBZ.gunPoseFrame stamp). */
  const JAIL_AIM_HOLD = 0.4;
  let jailFrame = 0;
  CBZ.gunPoseFrame = 0;
  function jailAimIntent(a) {
    return !!a.poseAimBack || (a._aimIntentT != null && GD.now() - a._aimIntentT < JAIL_AIM_HOLD);
  }
  function jailMark(a) {
    const r = a.rage;
    if (r && !r.dead) {
      const p = r.pos || (r.group && r.group.position);
      if (p) return { p: p, chest: r.isPlayer ? 1.05 : 0.95 };
    }
    const P = CBZ.player;
    return P && P.pos && !P.dead ? { p: P.pos, chest: 1.05 } : null;
  }
  function jailPitch(a, dt) {
    const m = jailMark(a), me = a.group && a.group.position;
    let want = 0;
    if (m && me) {
      const th = Math.hypot(m.p.x - me.x, m.p.z - me.z) || 0.001;
      // shoulder (1.84 local collar x HUMAN_SCALE 0.70) -> his chest; negative = barrel up
      want = -Math.atan2((m.p.y || 0) + m.chest - ((me.y || 0) + 1.29), th);
      want = Math.max(-0.75, Math.min(0.75, want));
    }
    const cur = a._aimPitch == null ? want : a._aimPitch;
    a._aimPitch = cur + (want - cur) * Math.min(1, 12 * (dt || 1 / 60));
    return a._aimPitch;
  }
  function jailSkip(a) {
    const ch = a.char;
    if (!ch || !ch.parts || a.dead || a.escaped || (a.ko > 0) || (a.koT > 0) || ch.koT > 0 || ch.koPose) return true;
    if (a.cuffed || a.restraint || ch.cuffed) return true;
    if (a.surrender || (a.surrenderT || 0) > 0 || a.poseHandsUp || ch.handsUp || ch.surrender) return true;
    if (ch.lying || ch.sitting || a._propSeat || ch.traversePose || a._traversal) return true;
    if (CBZ.verbs && CBZ.verbs.held && CBZ.verbs.held(a)) return true;
    if (CBZ.climb && CBZ.climb.owns && CBZ.climb.owns(a)) return true;
    const ph = a._phys;
    return !!(ph && (ph.down > 0 || ph.air || ph.heldBy));
  }
  function poseJailList(list, dt) {
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a || !a.armed || a._holstered || a._gunHidden) continue;
      if (a.group && a.group.visible === false) continue;
      if (jailSkip(a)) continue;
      pivot(a, dt);
      const prop = a._weaponProp && a._weaponProp.visible ? a._weaponProp : syncActorWeapon(a);
      if (!prop || !prop.visible || (prop.userData && prop.userData.weaponMelee)) continue;
      if (CBZ.holds.hands(prop, IN_WORLD) < 2) continue;
      let ok = false;
      if (jailAimIntent(a)) {
        try { ok = GH.pitchNpc(a.char, prop, jailPitch(a, dt)); } catch (e) { ok = false; }
        if (!ok) setReadyPose(a.char, prop);
      } else {
        a._aimPitch = null;
        setLowReady(a, prop);
      }
      bipodFromPosture(a, prop, dt);
      a._gunPoseF = jailFrame;
    }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(41.7, function (dt) {
    if (!CBZ.game || CBZ.game.mode !== "escape") return;
    CBZ.gunPoseFrame = ++jailFrame;
    poseJailList(CBZ.guards, dt); poseJailList(CBZ.npcs, dt);
  });
  /* ---- BIPOD FROM POSTURE (the one line of bipod logic an NPC needs) -------
     A bipod'd gun (weapons/appearances/lmg.js userData.bipod) in an actor's
     hands unfolds its legs when the body is PRONE and still — the NPC half of
     fpsmode's bipodActive() (the player's own guns are driven there and in
     holsterprops.js). Folds again the moment he rises or crawls. */
  function bipodFromPosture(actor, prop, dt) {
    const b = prop && prop.userData && prop.userData.bipod;
    if (!b || !b.drive) return;
    const ch = actor.char;
    b.drive(!!(ch && ch.pronePose) && !(Math.abs(actor.speed || 0) >= 0.8), dt == null ? 1 / 30 : dt);
  }
  CBZ.actorBipodFromPosture = bipodFromPosture;
  // every mode: a body no longer asked for its bladed ready pose turns its
  // head back (the neck counter-turn is a baked offset, see GH.ready)
  if (CBZ.onUpdate) CBZ.onUpdate(36.5, function (dt) { GH.readyDecay(dt); });

  // ---- CANONICAL HOLSTER INTENT --------------------------------------------
  // WHY: police.js holsters by flipping .armed — honored above forever (back-
  // compat). But .armed doubles as "this actor HAS a gun", so any system that
  // wants "the gun stays his, it's just in the leather" (gang truces, club
  // door checks, cop adoption later) sets intent here instead of mutating
  // .armed and confusing threat-assessment readers. Visibility flip ONLY: the
  // prop never leaves its socket and a re-draw never rebuilds geometry.
  function actorHolster(actor, on) {
    if (!actor) return;
    actor._holstered = on !== false;
    if (actor._holstered) {
      if (actor.weapon) actor._beltGun = actor.weapon;   // what rides the belt (same field police.js uses)
      if (actor._weaponProp) actor._weaponProp.visible = false;
    } else {
      if (!actor.weapon && actor._beltGun) actor.weapon = actor._beltGun;
      if (actor.armed && !actor.dead) syncActorWeapon(actor);
    }
  }

  CBZ.weaponIdFromName = normalizeWeaponId;
  CBZ.buildActorWeapon = buildActorWeapon;
  CBZ.syncActorWeapon = syncActorWeapon;
  CBZ.actorHolster = actorHolster;
  // Use the visible rib cage for rounds fired at the local player. The
  // shoulder and hip pivots move with stance, lean, stature and stairs.
  const jointPoint = new THREE.Vector3(), chest = new THREE.Vector3();
  CBZ.playerTorsoPoint = function (out) {
    const P = CBZ.player, ch = CBZ.playerChar, b = ch?.parts;
    if (!P?.pos || P.driving || !b?.la || !b.ra || !b.ll || !b.rl) return out;
    b.la.getWorldPosition(chest);
    chest.add(b.ra.getWorldPosition(jointPoint)).multiplyScalar(.36);
    chest.addScaledVector(b.ll.getWorldPosition(jointPoint), .14);
    chest.addScaledVector(b.rl.getWorldPosition(jointPoint), .14);
    // A teleport can precede the rig update by one frame.
    const dy = chest.y - P.pos.y;
    if (dy > .08 && dy < 2.4 && (chest.x - P.pos.x) ** 2 + (chest.z - P.pos.z) ** 2 < 1.6) {
      out.x = chest.x; out.y = chest.y; out.z = chest.z;
    }
    return out;
  };
  CBZ.actorMuzzle = actorMuzzle;
  CBZ.actorAimAt = actorAimAt;
  CBZ.actorOnMark = actorOnMark;
  CBZ.actorReadyPose = function (actor, dt) {
    const prop = syncActorWeapon(actor);
    if (!prop || !actor || !actor.char) return prop;
    actor._aimIntentT = GD.now();
    // a long gun in the prison is posed (pitched onto the mark) by the one
    // jail pass at 41.7 — posing it here as well was a second, level writer
    if (CBZ.game && CBZ.game.mode === "escape" && !(prop.userData && prop.userData.weaponMelee) &&
        CBZ.holds.hands(prop, IN_WORLD) >= 2) return prop;
    setReadyPose(actor.char, prop); bipodFromPosture(actor, prop, dt);
    return prop;
  };
})();
