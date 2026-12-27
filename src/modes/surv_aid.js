/* ============================================================
   modes/surv_aid.js: CBZ.survAid, WHO IS HURT AND WHO GETS TO THEM.

   A disaster used to do one of two things to a survivor: kill him, or leave
   him walking about at 10 hp as if nothing had happened. The ones it does not
   kill it now leaves where it caught them, with what it did to them:

     bleed    cut open: he holds it, it soaks through, and it is a couple of
              minutes. A dressing.
     leg      broken: he is not going anywhere. A splint.
     breath   pulled out of the water, or found in the smoke: not breathing.
              Hands on the breastbone.
     cold     chilled through. A blanket, and somebody's hands.
     pinned   a slab came down across his legs. It takes two to lift, or one
              with a bar. Then the leg.

   ONE PAIR OF HANDS DOES IT ALL. The player, a passer-by, a friend and the
   ambulance crew go through the same treat(): kneel beside him, hands to the
   wound (measured off his own body), the work a beat at a time, and he gets
   up, or he does not. Nothing is instant and nothing is a dice roll: how long
   he has left is a clock that started when he was hit.

   WHAT YOU DID IS REMEMBERED. Somebody you got to follows you for a while,
   comes when you are straining at a slab, and kneels down by YOU when you are
   the one on the ground (modes/surv_camp.js and surv_evac.js read the same
   list: who sits with whom, who was got off the island).

   The ambulance crew (modes/surv_medics.js) work off this same list.

   API: hurt(actor, cause, imp) · list · treat(medic, patient, o) · close(I) ·
        woundAt(I, out) · friends · saved · helped() · lost() · busy()
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, C = CBZ && CBZ.survCrew;
  if (!C) return;
  const g = CBZ.game, clamp = C.clamp, smooth = C.smooth;
  const MV = () => CBZ.moves, h01 = (a, b, s) => CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5;
  const PHONE = CBZ.deviceClass === "phone";
  const MAX = PHONE ? 7 : 11;
  const list = [], jobs = [];
  const AID = CBZ.survAid = { list, jobs, friends: new Set(), saved: [], lostN: 0, byYou: 0 };
  let clock = 0;
  AID.now = () => clock;
  AID.helped = () => AID.byYou;
  AID.lost = () => AID.lostN;

  /* ---- things made once --------------------------------------------------- */
  let G = null;
  function geo() {
    if (G) return G;
    const box = CBZ.boxGeom || ((x, y, z) => new THREE.BoxGeometry(x, y, z)), mat = (h) => CBZ.cmat ? CBZ.cmat(h) : new THREE.MeshLambertMaterial({ color: h });
    const slab = new THREE.BoxGeometry(2.1, 0.2, 0.95, 5, 1, 3), p = slab.attributes.position;
    for (let i = 0; i < p.count; i++) {                       // broken edges, not a tile
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = h01(Math.round(x * 9), Math.round(z * 9), 0x5a1);
      if (Math.abs(x) > 1 || Math.abs(z) > 0.46) p.setXYZ(i, x * (0.86 + 0.16 * k), y * (0.8 + 0.3 * k), z * (0.84 + 0.2 * k));
    }
    slab.computeVertexNormals(); slab._shared = true;
    const bar = new THREE.CylinderGeometry(0.011, 0.011, 1, 5); bar._shared = true;
    const roll = new THREE.CylinderGeometry(0.034, 0.034, 0.075, 10); roll._shared = true;
    return (G = { slab, bar, roll, box, conc: mat(0x8f8b84), steel: mat(0x6a4a38), gauze: mat(0xeae5d8), wood: mat(0xb08d5f), mat });
  }
  function dust(x, y, z, n) { C.puff("dust", { x, y, z, n: n || 6, r: 0.8, vy: 0.5, vr: 1.3, life: 1.5, lifeR: 0.5, size: 0.35, grow: 1.5, tone: 0.3 }); }

  /* ---- who is hurt, and how ------------------------------------------------- */
  const LINE = {
    bleed: ["I'm bleeding! Somebody!", "Over here! I'm cut bad!", "Please, it won't stop."],
    leg: ["My leg! I can't get up!", "Don't leave me here!", "Help! It's broken!"],
    cold: ["So cold...", "I can't feel my hands."],
    pinned: ["Get it off me!", "I'm stuck! Under here!", "Help! I can't move it!"],
  };
  const THANKS = ["Thank you. Thank you.", "I thought that was it.", "You came back for me.", "I owe you one.", "I'm with you. Lead on."];
  AID.of = (b) => (b && b._inj) || null;
  function sort(b, why) {
    const k = h01(Math.round(b.pos.x * 7), Math.round(b.pos.z * 7), 0x41d);
    why = String(why || "");
    if (/drown|swept|sea|wave|flood|under water|tsunami|surf/i.test(why)) return "breath";
    if (/smoke|ash|gas|fume|chok/i.test(why)) return "breath";
    if (/cold|froz|freez|blizzard|exposure|snow/i.test(why)) return "cold";
    if (/crush|collaps|rubble|bur(y|ied)|building|debris|quake|roof|wall/i.test(why)) return k < 0.62 ? "pinned" : k < 0.85 ? "leg" : "bleed";
    if (/burn|fire|flame|lava|scald|meteor|blast|glass|hail/i.test(why)) return k < 0.75 ? "bleed" : "leg";
    return k < 0.45 ? "bleed" : "leg";
  }
  const LEFT = { bleed: 165, leg: 600, breath: 100, cold: 190, pinned: 260 };
  AID.hurt = function (b, why, imp, kind) {
    if (!C.on() || !b || b.dead || b.isPlayer || b._inj || b === C.playerActor() || CBZ.bots.indexOf(b) < 0) return null;
    let n = 0; for (const i of list) if (!i.done) n++;
    if (n >= MAX) return null;
    if (b._ride || b._boat) return null;
    const I = { b, kind: kind || sort(b, why), t: 0, state: "wait", left: 0, side: h01(Math.round(b.pos.x * 3), Math.round(b.pos.z * 3), 0x77) < 0.5 ? -1 : 1,
      zone: "", by: null, call: 2, done: false, imp: imp || null };
    I.left = LEFT[I.kind];
    b._inj = I; list.push(I);
    return I;
  };
  function lay(I) {
    const b = I.b;
    if (b._svc) C.free(b); else { C.stop(b); C.let(b); }
    // carried over backward by it: he ends on his back, where he can be got at
    const y = b.group.rotation.y;
    if (CBZ.body && CBZ.body.knockdown) CBZ.body.knockdown(b, { dir: { x: -Math.sin(y), z: -Math.cos(y) }, force: 2.2, t: 999, forceDown: true });
    b._phys && (b._phys.down = 999);
    I.state = "down"; I.t = 0;
    if (I.kind === "bleed") {
      I.zone = ["thighL", "thighR", "forearmL", "ribsR"][(h01(b.pos.x, b.pos.z, 0x99) * 4) | 0];
      const VT = CBZ.vitals;
      if (VT && VT.wound) {
        const z = I.zone === "thighL" ? "legL" : I.zone === "thighR" ? "legR" : I.zone === "forearmL" ? "armL" : "abdomen";
        try {
          VT.wound(b, { kind: "slash", zone: z, noKill: true });
          const R = VT.of(b), bl = R.bleeds[R.bleeds.length - 1];
          if (bl) { bl.rate = bl.rate0 = 0.0025; bl.tau = 9999; bl.artery = false; }
        } catch (e) {}
      }
    } else if (I.kind === "leg") I.zone = I.side < 0 ? "shinL" : "shinR";
  }
  // where on him the hands go
  const NAME = { thighL: "thighL", thighR: "thighR", forearmL: "forearmL", ribsR: "ribsR", shinL: "thighL", shinR: "thighR" };
  const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _d = { x: 0, z: 0 }, _s = new THREE.Vector3();
  function woundAt(I, out) {
    const ch = I.b.char;
    if (I.kind === "leg" && ch.low) {                      // the shin, a hand under the knee
      const s = I.side < 0 ? ch.low.ll : ch.low.rl;
      if (s) { s.updateWorldMatrix(true, false); return out.set(0, -0.2, 0.03).applyMatrix4(s.matrixWorld); }
    }
    if (I.kind === "breath" || I.kind === "cold") return C.point(I.b, "chest", out);
    return C.point(I.b, NAME[I.zone] || "thighL", out);
  }
  AID.woundAt = woundAt;

  /* ---- the slab --------------------------------------------------------------- */
  function dropSlab(I) {
    const A = C.arena(), K = geo(), b = I.b;
    C.lieDir(b, _d);
    const m = new THREE.Mesh(K.slab, K.conc);
    m.castShadow = true; m.receiveShadow = true;
    for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(K.bar, K.steel); r.rotation.z = Math.PI / 2 + (i - 1) * 0.22; r.scale.y = 0.45; r.position.set(1.1, 0.02, (i - 1) * 0.26); m.add(r); }
    A.root.add(m);
    C.point(b, "belt", _p);
    const cx = _p.x - _d.x * 0.5, cz = _p.z - _d.z * 0.5;      // over the thighs
    I.slab = { m, x: cx, z: cz, yaw: Math.atan2(_d.x, _d.z), gy: C.ground(cx, cz), h: 2.6, vy: 0, down: false, lift: 0, hands: [], ox: _d.x, oz: _d.z };
    m.position.set(cx, I.slab.gy + 3, cz);
    m.rotation.set(0, I.slab.yaw, 0);
  }
  function slabTick(I, dt) {
    const S = I.slab; if (!S) return;
    if (!S.down) {
      S.vy -= 9.8 * dt; S.h += S.vy * dt;
      if (S.h <= 0) {
        S.h = 0; S.down = true;
        dust(S.x, S.gy + 0.3, S.z, 14);
        if (CBZ.sfxAt) CBZ.sfxAt("collapse", S.x, S.z, { volume: 0.5 });
        C.say(I.b, "Aah!", 1.4);
      }
    }
    // one end in the dirt, the other up on him; lifted, it goes up at the free end
    const rest = 0.20 + S.h, up = S.lift;
    S.m.position.set(S.x, S.gy + rest + up * 0.42 + (S.shake || 0), S.z);
    S.m.rotation.set(0, S.yaw, 0);
    S.m.rotateZ(0.13 - up * 0.10 + (S.shake || 0) * 0.5); S.m.rotateX(-0.06 + up * 0.30);
  }
  // where a lifter stands: two along the edge by his feet, then one at each end (never by his head: that is his way out)
  const SPOT = [-0.62, 0.62, -1.46, 1.46];
  function slabSpot(S, k, out) {
    const ax = Math.cos(S.yaw), az = -Math.sin(S.yaw), lx = SPOT[k & 3], end = (k & 3) > 1;       // (ax, az): the slab's long way
    out.x = S.x + ax * lx - (end ? 0 : S.ox * 0.90); out.z = S.z + az * lx - (end ? 0 : S.oz * 0.90);
    out.face = end ? Math.atan2(-ax * lx, -az * lx) : Math.atan2(S.ox, S.oz);
    out.lx = end ? Math.sign(lx) : lx; out.lz = end ? 0 : -0.42; out.end = end;
    return out;
  }
  const strength = (a) => a === CBZ.player && CBZ.survKit && CBZ.survKit.has && CBZ.survKit.has("crowbar") ? 2 : 1;
  // you straining at it is something people see
  function callHands(I) {
    const S = I.slab, L = C.near(S.x, S.z, 26, (b) => C.idle(b) || (b._svc === "friend"));
    let want = 3 - S.hands.length;
    L.sort((a, b) => (AID.friends.has(b) ? 1 : 0) - (AID.friends.has(a) ? 1 : 0) || a._nd - b._nd);
    for (const b of L) {
      if (want <= 0) break;
      if (C.danger(b.pos.x, b.pos.z) > 0.35) continue;
      if (b._svc === "friend") b._svc = null;
      if (!C.claim(b, "lift")) continue;
      S.hands.push({ a: b, k: freeSlot(S), on: false, t: 0 });
      if (want-- === 3 - S.hands.length + 1) C.say(b, "Hold on! I've got this side.", 2.2);
    }
  }
  function freeSlot(S) { for (let k = 0; k < 4; k++) if (!S.hands.some((h) => h.k === k)) return k; return 3; }
  function startLift(I, who) {
    const S = I.slab; if (!S || !S.down || S.hands.some((h) => h.a === who)) return false;
    S.hands.push({ a: who, k: freeSlot(S), on: false, t: 0 });
    if (who !== CBZ.player) C.claim(who, "lift");
    return true;
  }
  const _sp = { x: 0, z: 0, face: 0, lx: 0, lz: 0, end: false };
  const LIFT_WALK = { speed: 2.2 };
  function liftTick(I, dt) {
    const S = I.slab; if (!S || !S.down || I.state !== "down") return;
    if (!S.hands.length) { S.lift = Math.max(0, S.lift - dt * 2); S.shake = 0; return; }
    let pow = 0, you = false;
    for (let i = S.hands.length - 1; i >= 0; i--) {
      const h = S.hands[i], a = h.a, P = CBZ.player, me = a === P;
      if (a.dead || (!me && (!C.up(a) || C.danger(a.pos.x, a.pos.z) > 0.6))) { if (!me) C.free(a); S.hands.splice(i, 1); continue; }
      slabSpot(S, h.k, _sp);
      const d = Math.hypot(a.pos.x - _sp.x, a.pos.z - _sp.z);
      h.t += dt;
      if (me) {
        you = true;
        const ch = CBZ.playerChar;
        // (his hands are full of concrete: nothing else moves this body, so its own animation is run from here)
        if (owned) { ch.crouch = !!h.on && S.lift < 0.42; ch.group.position.copy(P.pos); if (CBZ.animChar) CBZ.animChar(ch, h.gs || 0, dt); }
        if (!h.on) {
          // his feet to the edge of it, by his own legs
          if (d > 0.22 && h.t < 2.4) { own(true); h.mv = h.mv || MV().motor(P); MV().step(h.mv, P.pos, ch.group.rotation.y, _sp.x, _sp.z, LIFT_WALK, dt); ch.group.rotation.y = h.mv.yaw; h.gs = h.mv.gs; }
          else { h.on = true; h.t = 0; own(true); }
          if (h.t > 0.5 && wantsOut()) { own(false); S.hands.splice(i, 1); continue; }
        } else {
          ch.group.rotation.y += MV().wrap(_sp.face - ch.group.rotation.y) * Math.min(1, dt * 8);
          h.gs = 0;
          if (P.dead || (wantsOut() && h.t > 0.4)) { own(false); S.hands.splice(i, 1); continue; }
          if (h.t > 0.8 && S.hands.length < 3 && !S.called && strength(P) < 2) { S.called = true; S.recall = 5; if (CBZ.speech) C.say(C.playerActor(), "Somebody! Give me a hand here!", 2.4); callHands(I); }
        }
      } else if (!h.on) {
        if (d > 0.5) { C.go(a, _sp.x, _sp.z, { speed: d > 5 ? 4 : 2.6, face: _sp.face }); if (h.t > 16) { C.free(a); S.hands.splice(i, 1); } }
        else { C.stop(a); C.hold(a); h.on = true; h.t = 0; }
      } else {
        a.pos.x += (_sp.x - a.pos.x) * Math.min(1, dt * 5); a.pos.z += (_sp.z - a.pos.z) * Math.min(1, dt * 5);
        a.group.rotation.y += MV().wrap(_sp.face - a.group.rotation.y) * Math.min(1, dt * 7);
        if (a.char) a.char.crouch = S.lift < 0.42;
        C.pose(a, dt, 0);
        // nobody else is coming: he stops and shouts for somebody
        if (h.t > 5 && S.hands.length < 2) { h.t = 1; S.called = false; }
      }
      if (h.on && h.t > 0.55) pow += strength(a);
    }
    if (!you && S.hands.length && !S.called) { S.called = true; S.recall = 6; callHands(I); }
    if (S.called && (S.recall -= dt) <= 0) S.called = false;
    S.pow = pow;
    // one man moves it a hand's breadth and it comes back down on him; two have it
    const goal = pow >= 2 ? 1 : pow >= 1 ? 0.13 : 0;
    S.lift += clamp(goal - S.lift, -1.2 * dt, (pow >= 3 ? 0.9 : 0.62) * dt);
    S.shake = pow > 0 && S.lift < 0.9 ? (Math.sin(I.t * 31) + Math.sin(I.t * 47)) * 0.006 * (pow < 2 ? 1.6 : 1) : 0;
    if (pow > 0 && (S.gr = (S.gr || 0) - dt) <= 0) { S.gr = 1.7; if (CBZ.sfxAt) CBZ.sfxAt("rumble", S.x, S.z, { volume: 0.22, pitch: 1.5 }); dust(S.x, S.gy + 0.2, S.z, 2); }
    if (S.lift >= 0.97) {
      // clear of him: he drags himself back out on his elbows
      S.out = (S.out || 0) + dt;
      const b = I.b, v = 0.75 * smooth(Math.min(1, S.out / 0.4)) * dt;
      b.pos.x += S.ox * v; b.pos.z += S.oz * v; b.group.position.copy(b.pos);
      if (S.out > 1.7) {
        for (const h of S.hands) { if (h.a === CBZ.player) { own(false); credit(I, CBZ.player); } else { C.free(h.a); I.lifter = h.a; } }
        S.hands.length = 0; S.free = 0.001;
        I.kind = "leg"; I.zone = I.side < 0 ? "shinL" : "shinR"; I.left = LEFT.leg; I.call = 1.5;
        if (CBZ.sfxAt) CBZ.sfxAt("land", S.x, S.z, { volume: 0.9 });
      }
    }
  }
  // the slab let go of: it comes down where they stood under it a second ago, and stays there
  function slabFall(I, dt) {
    const S = I.slab; if (!S || !S.free || S.set) return;
    S.lift -= dt * 3.2; S.shake = 0;
    if (S.lift <= -0.42) { S.lift = -0.42; S.set = true; dust(S.x, S.gy + 0.2, S.z, 10); if (CBZ.sfxAt) CBZ.sfxAt("thud", S.x, S.z, { volume: 0.8 }); }
  }

  /* ---- the player's own body, lent to the job -------------------------------- */
  let owned = false;
  function own(on) {
    const P = CBZ.player;
    if (on === owned) return;
    owned = on;
    if (on) { P._doorArc = true; P._doorArcOwner = "aid"; P.vel && P.vel.set && P.vel.set(0, 0, 0); P.speed = 0; }
    else { if (P._doorArcOwner === "aid") { P._doorArc = false; P._doorArcOwner = null; } if (CBZ.playerChar) CBZ.playerChar.crouch = false; }
  }
  // is he pushing the stick (or the keys): he wants out of this
  function wantsOut() {
    const k = CBZ.keys || {}, t = CBZ.touchStickAxis && CBZ.touchStickAxis();
    if (k.w || k.a || k.s || k.d || k.arrowup || k.arrowdown || k.arrowleft || k.arrowright) return true;
    return !!(t && Math.abs(t.x) + Math.abs(t.y) > 0.35);
  }
  AID.busy = () => owned || jobs.some((T) => T.me);
  AID.wantsOut = wantsOut;

  /* ---- hands on him ------------------------------------------------------------
     The beats of each job, seconds, for somebody who knows what he is doing and
     has the kit. `slow` is everybody else, with a torn shirt and no idea. */
  const BEATS = {
    bleed: [["press", 1.4], ["wrap", 3.4], ["tie", 0.7]],
    leg: [["feel", 1.2], ["board", 1.7], ["wrap", 3.2], ["tie", 0.7]],
    breath: [["tilt", 1.3], ["push", 6.6], ["give", 1.9], ["push", 4.4], ["wait", 1.2]],
    cold: [["wrapup", 2.3], ["rub", 3.2]],
  };
  const PUSH = 1.85;                                         // compressions a second (110 a minute)
  AID.verbFor = function (I) { return !I || I.done || I.state !== "down" ? "" : { bleed: "Bandage", leg: "Splint", breath: "CPR", cold: "Blanket", pinned: "Lift" }[I.kind]; };
  AID.treat = function (m, b, o) {
    const I = b && b._inj; if (!I || I.done || I.state !== "down" || I.kind === "pinned" || I.job) return false;
    const me = m === CBZ.player;
    if (!me && !(C.up(m))) return false;
    woundAt(I, _p); C.lieDir(b, _d);
    // his near side, square on
    const mp = m.pos, sx = _d.z, sz = -_d.x, sd = (mp.x - _p.x) * sx + (mp.z - _p.z) * sz >= 0 ? 1 : -1;
    const back = 0.44, x = _p.x + sx * sd * back, z = _p.z + sz * sd * back;
    if (Math.hypot(mp.x - x, mp.z - z) > 5) return false;
    const T = { m, I, b, me, ph: 0, t: 0, slow: (o && o.slow) || 1, kit: !!(o && o.kit), state: "go", all: 0, done: 0, sd };
    for (const q of BEATS[I.kind]) T.all += q[1];
    const ok = MV().kneel(m, { at: { x, z }, look: { x: _p.x, z: _p.z }, onDone() { T.state = "work"; }, onAbort() { T.state = "off"; } });
    if (!ok) return false;
    if (!me) C.hold(m);
    I.job = T; I.sd = sd; jobs.push(T);
    return true;
  };
  function credit(I, who) {
    if (who !== CBZ.player) { I.b._savedBy = who; return; }
    if (I.credited) return; I.credited = true;
    AID.byYou++; if (AID.saved.indexOf(I.b) < 0) AID.saved.push(I.b);
    I.b._savedBy = CBZ.player; AID.friends.add(I.b);
  }
  function finish(T, ok) {
    const I = T.I, b = T.b, m = T.m;
    I.job = null; const i = jobs.indexOf(T); if (i >= 0) jobs.splice(i, 1);
    if (T.roll && T.roll.parent) T.roll.parent.remove(T.roll);
    if (T.me) { if (MV().posture(m) !== "stand") MV().stand(m); }
    else if (!m.dead) { MV().stand(m, { onDone() { C.let(m); } }); if (m.char) CBZ.setCharPose && CBZ.setCharPose(m.char, "stand"); m._aidT = 0.9; if (m._svc === "aid") m._letgo = 1.1; }
    if (!ok) return;
    credit(I, m);
    I.state = "treated"; I.t = 0; I.done = true; I.by = m;
    b.hp = Math.max(b.hp || 0, 52);
    const VT = CBZ.vitals;
    if (I.kind === "leg") { splint(I); I.lame = 0.85; } else I.lame = /thigh/.test(I.zone) ? 0.4 : 0;
    if (I.kind === "bleed" && VT && VT.dress) { try { VT.dress(b, { blood: 0.25 }); } catch (e) {} }
    I.up = I.kind === "breath" ? 3.2 : I.kind === "leg" ? 9 : 1.3;
    if (I.kind === "breath") { if (CBZ.cough) { try { CBZ.cough(1, false, C.dist(b, CBZ.player.pos.x, CBZ.player.pos.z)); } catch (e) {} } }
    I.thank = 1.0;
  }
  function splint(I) {
    const K = geo(), s = I.b.char.low && (I.side < 0 ? I.b.char.low.ll : I.b.char.low.rl); if (!s || I.sp) return;
    const n = new THREE.Group();
    for (const x of [-0.075, 0.075]) { const w = new THREE.Mesh(K.box(0.018, 0.42, 0.06), K.wood); w.position.set(x, -0.2, 0); n.add(w); }
    for (const y of [-0.06, -0.2, -0.33]) { const c = new THREE.Mesh(wrapGeo(), K.gauze); c.position.y = y; c.scale.set(0.088, 0.05, 0.074); n.add(c); }
    s.add(n); I.sp = n;
  }
  let WG = null;
  function wrapGeo() { if (!WG) { WG = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true); WG._shared = true; } return WG; }
  function jobTick(T, dt) {
    const m = T.m, I = T.I, b = T.b;
    const post = MV().posture(m);
    if (b.dead || m.dead || I.state !== "down" || T.state === "off") return finish(T, false);
    if (!T.me && !C.held(m)) { C.hold(m); }
    if (!T.me && (CBZ.body.busy(m) || C.danger(m.pos.x, m.pos.z) > 0.55)) { if (m._svc !== "medic") C.free(m); return finish(T, false); }
    if (!T.me) C.pose(m, dt, 0);
    if (T.state === "go") { T.go = (T.go || 0) + dt; if (T.go > 6) return finish(T, false); return; }
    if (T.me && (wantsOut() && T.t + T.ph > 0.3 || post !== "kneel" || CBZ.player.dead)) return finish(T, false);
    const B = BEATS[I.kind][T.ph], len = B[1] * T.slow;
    T.t += dt; T.done += dt / T.slow; T.beat = B[0]; T.u = clamp(T.t / len, 0, 1);
    I.left = Math.max(I.left, 12);                                  // somebody has him
    const at = woundAt(I, _p);
    if (T.me && CBZ.workLine) CBZ.workLine("aid", T.lineAt || (T.lineAt = { x: 0, y: 0, z: 0 }), T.done / T.all), T.lineAt.x = at.x, T.lineAt.y = at.y + 0.35, T.lineAt.z = at.z;
    if (B[0] === "wrap" && T.u > 0.35 && !T.dressed) {
      T.dressed = true;
      if (I.kind === "bleed" && CBZ.vitals && CBZ.vitals.dress) { try { CBZ.vitals.dress(b, {}); } catch (e) {} }
      if (CBZ.sfxAt) CBZ.sfxAt("cloth", at.x, at.z, { volume: 0.5 });
    }
    if (B[0] === "board" && T.u > 0.55 && !I.sp) { splint(I); for (const c of I.sp.children) if (c.geometry === WG) c.visible = false; if (CBZ.sfxAt) CBZ.sfxAt("click", at.x, at.z, { volume: 0.4 }); }
    if (B[0] === "wrap" && I.sp) { let k = 0; for (const c of I.sp.children) if (c.geometry === WG) c.visible = T.u > (k++ + 0.7) / 3.2; }
    if (B[0] === "wrapup" && T.u > 0.5 && !I.blanket) { I.blanket = true; if (CBZ.wornKit) { try { CBZ.wornKit.wear(b.char, "blanket"); } catch (e) {} } if (CBZ.sfxAt) CBZ.sfxAt("cloth", at.x, at.z, { volume: 0.6 }); }
    if (B[0] === "push") { const n = Math.floor(T.t * PUSH); if (n !== T.n) { T.n = n; if (CBZ.sfxAt) CBZ.sfxAt("cloth", at.x, at.z, { volume: 0.22, pitch: 0.7 }); } }
    if (T.u >= 1) { T.ph++; T.t = 0; T.n = -1; if (T.ph >= BEATS[I.kind].length) finish(T, true); }
  }
  // the hands themselves (after every other pose; the lean is what brings them there)
  const _l = new THREE.Vector3(), _r = new THREE.Vector3();
  function jobLate(T) {
    if (T.state !== "work" || !T.beat) return;
    const m = T.m, ch = T.me ? CBZ.playerChar : m.char, b = T.b, I = T.I, w = Math.min(1, (T.done || 0) / 0.35);
    if (!ch || (T.me && CBZ.fps && CBZ.fps.active)) return;
    woundAt(I, _p); _l.copy(_p); _r.copy(_p);
    const f = m === CBZ.player ? ch.group.rotation.y : m.group.rotation.y, rx = -Math.cos(f), rz = Math.sin(f);
    const t = T.t, u = T.u; let lean = 0.42, k = 1, look = 0.35;
    switch (T.beat) {
      case "press": { const s = 0.012 * Math.sin(t * 5); _l.y += 0.05 + s; _r.y += 0.075 + s; _r.x += rx * 0.02; lean = 0.5; break; }
      case "feel": { _l.x -= rx * 0.13; _l.z -= rz * 0.13; _r.x += rx * (0.10 + 0.05 * Math.sin(t * 3)); _r.z += rz * (0.10 + 0.05 * Math.sin(t * 3)); _l.y += 0.06; _r.y += 0.06; break; }
      case "board": {                                           // down beside him for the board, and up against the leg with it
        const q = u < 0.45 ? smooth(u / 0.45) : 1 - smooth((u - 0.45) / 0.3);
        _r.x += rx * (0.08 + 0.42 * q); _r.z += rz * (0.08 + 0.42 * q); _r.y += 0.06 - 0.02 * q; _l.x -= rx * 0.1; _l.z -= rz * 0.1; _l.y += 0.07; lean = 0.5; break;
      }
      case "wrap": {                                            // over, under, over: the roll goes round, the other hand holds the end down
        const a = t * 5.2 / T.slow, c = Math.cos(a), s = Math.sin(a);
        C.lieDir(b, _d);
        _r.x += _d.z * T.sd * 0.10 * c; _r.z += -_d.x * T.sd * 0.10 * c; _r.y += 0.06 + 0.075 * s; _l.y += 0.09; _l.x += _d.x * 0.1; _l.z += _d.z * 0.1; lean = 0.46 + 0.03 * s;
        break;
      }
      case "tie": { const q = Math.sin(u * Math.PI) * 0.13; _l.x -= rx * q; _l.z -= rz * q; _r.x += rx * q; _r.z += rz * q; _l.y += 0.1; _r.y += 0.1; break; }
      case "tilt": { C.point(b, "headCenter", _l); _r.copy(_l); C.lieDir(b, _d); _l.x += _d.x * 0.07; _l.z += _d.z * 0.07; _l.y += 0.1; _r.x -= _d.x * 0.1; _r.z -= _d.z * 0.1; _r.y += 0.05; lean = 0.55; break; }
      case "push": {                                            // straight arms, the weight of the shoulders, all the way up again
        const c = (t * PUSH) % 1, q = c < 0.42 ? smooth(c / 0.42) : 1 - smooth((c - 0.42) / 0.5);
        _l.y += 0.055 - 0.055 * q; _r.y += 0.085 - 0.055 * q; lean = 0.66 + 0.10 * q; look = 0.2; T.press = q; break;
      }
      case "give": { C.point(b, "headCenter", _l); _r.copy(_l); C.lieDir(b, _d); _l.x += _d.x * 0.08; _l.z += _d.z * 0.08; _l.y += 0.09; _r.x -= _d.x * 0.1; _r.z -= _d.z * 0.1; _r.y += 0.05; lean = 0.5 + 0.62 * Math.sin(Math.min(1, u * 1.15) * Math.PI); look = 0.5; break; }
      case "wait": { C.point(b, "headCenter", _l); _l.y += 0.06; _r.y += 0.06; lean = 0.6; look = 0.5; break; }
      case "wrapup": { const q = Math.sin(u * Math.PI); _l.x -= rx * 0.24 * (1 - q * 0.5); _l.z -= rz * 0.24 * (1 - q * 0.5); _r.x += rx * 0.24 * (1 - q * 0.5); _r.z += rz * 0.24 * (1 - q * 0.5); _l.y += 0.1 + 0.2 * q; _r.y += 0.1 + 0.2 * q; break; }
      case "rub": { const s = 0.09 * Math.sin(t * 9); _l.x -= rx * (0.15 - s); _l.z -= rz * (0.15 - s); _r.x += rx * (0.15 + s); _r.z += rz * (0.15 + s); _l.y += 0.09; _r.y += 0.09; break; }
    }
    ch.body.rotation.x += (lean - ch.body.rotation.x) * w;
    if (ch.neck) ch.neck.rotation.x = look;
    ch.group.updateMatrixWorld(true);
    k = w; C.reach(ch, _l, "l", k); C.reach(ch, _r, "r", k);
    if (ch.setHandPose) { const gp = T.beat === "wrap" || T.beat === "tie" || T.beat === "board" ? "grip" : "relaxed"; ch.setHandPose("r", gp); ch.setHandPose("l", "relaxed"); }
    // the roll of gauze in the working hand, for as long as it is being wound off
    const sock = ch.sockets && ch.sockets.rightHand;
    if (T.beat === "wrap" && sock) { if (!T.roll) { T.roll = new THREE.Mesh(geo().roll, geo().gauze); T.roll.rotation.z = Math.PI / 2; } if (T.roll.parent !== sock) sock.add(T.roll); T.roll.scale.setScalar(1.15 - 0.55 * u); }
    else if (T.roll && T.roll.parent) T.roll.parent.remove(T.roll);
    // and his chest goes down under them
    if (T.beat === "push" && b.char.body) b.char.body.scale.z = 1 - 0.10 * (T.press || 0); else if (b.char.body && b.char.body.scale.z !== 1) b.char.body.scale.z = 1;
  }
  function liftLate(I) {
    const S = I.slab; if (!S || S.free) return;
    for (const h of S.hands) {
      if (!h.on) continue;
      const me = h.a === CBZ.player, ch = me ? CBZ.playerChar : h.a.char; if (!ch) continue;
      slabSpot(S, h.k, _sp);
      // down on his haunches with his back straight (the crouch), up with his legs (liftTick lets it go)
      const w = smooth(h.t / 0.55), dn = w * (1 - smooth(S.lift / 0.55));
      ch.body.rotation.x += (0.24 + 0.40 * dn - ch.body.rotation.x) * w;
      ch.group.updateMatrixWorld(true); S.m.updateMatrixWorld(true);
      const yw = ch.group.rotation.y, rx = -Math.cos(yw), rz = Math.sin(yw);
      for (let q = -1; q <= 1; q += 2) {
        if (_sp.end) _s.set(_sp.lx, -0.07, q * 0.18); else _s.set(_sp.lx + q * 0.17, -0.07, _sp.lz);
        _s.applyMatrix4(S.m.matrixWorld);
        C.reach(ch, _s, (_s.x - ch.group.position.x) * rx + (_s.z - ch.group.position.z) * rz > 0 ? "r" : "l", w);
      }
      if (ch.setHandPose) { ch.setHandPose("l", "grip"); ch.setHandPose("r", "grip"); }
      if (ch.neck) ch.neck.rotation.x = -0.1 + 0.25 * dn;
    }
  }

  /* ---- what each of them does while he waits, and after ------------------------ */
  function injTick(I, dt) {
    const b = I.b;
    I.t += dt;
    if (b.dead) { if (!I.done) AID.lostN++; end(I); return true; }
    const p = b._phys;
    if (I.state === "wait") {
      // whatever threw him has to finish with him first; nobody lies down in water
      if (I.kind === "breath" ? C.wet(b.pos.x, b.pos.z) > 0.55 || b.swim : C.wet(b.pos.x, b.pos.z) > 0.3 || b.swim) { if (I.t > 70) { end(I); return true; } return false; }
      if (p && p.air || I.t < 0.35) return false;
      lay(I); return false;
    }
    if (I.state === "down") {
      if (p) { if (p.heldBy) { I.carried = 0.5; } else if (!(p.air)) p.down = Math.max(p.down, 999); }
      if (I.kind === "pinned" && !I.slab && I.t > 1.5) dropSlab(I);
      if (I.slab) { slabTick(I, dt); if (!I.slab.free) liftTick(I, dt); else slabFall(I, dt); }
      if (!I.job) I.left -= dt;
      if (I.left <= 0) { AID.lostN++; const s = CBZ.surv; end(I, true); s.killBot(b, null, "nobody came"); return true; }
      // he calls when there is somebody to hear it
      I.call -= dt;
      if (I.call <= 0 && I.kind !== "breath" && I.left > 14) {
        const P = CBZ.player, d = C.dist(b, P.pos.x, P.pos.z);
        I.call = 6 + 5 * h01(I.t, b.pos.x, 3);
        const L = LINE[I.kind]; if (d < 30 && L && !I.job) C.say(b, L[(h01(b.pos.x, Math.floor(I.t), 5) * L.length) | 0], 2.2);
      }
      return false;
    }
    if (I.slab) { slabTick(I, dt); slabFall(I, dt); }
    // treated: he gets his breath, he gets up, he goes where the others are
    if (I.state === "treated") {
      if (I.thank > 0 && (I.thank -= dt) <= 0 && I.by === CBZ.player) C.say(b, THANKS[(h01(b.pos.x, b.pos.z, 9) * THANKS.length) | 0], 2.8);
      if (I.t < I.up || I.keep) { if (p) p.down = Math.max(p.down, 1); return false; }
      if (p && p.down > 0.05) p.down = 0.05;
      if (C.up(b)) {
        I.state = "up"; I.t = 0;
        b._gaitMul = I.lame > 0.6 ? 0.5 : I.lame > 0 ? 0.8 : 0.92;
        if (I.lame && b.char) b.char.limp = { side: I.side, sev: I.lame };          // (an old one, for good: entities/character.js)
        b.hp = Math.max(b.hp, 58);
        if (I.kind === "leg") b._splinted = true;
        end(I);
        // off to the lawn by the church, unless it is you he is going with
        if (CBZ.survCamp && CBZ.survCamp.send && (I.by !== CBZ.player || I.lame > 0.6)) CBZ.survCamp.send(b, 1);
        return true;
      }
    }
    return false;
  }
  function end(I, dying) {
    if (I.job) { const T = I.job; I.job = null; const i = jobs.indexOf(T); if (i >= 0) jobs.splice(i, 1); if (T.roll && T.roll.parent) T.roll.parent.remove(T.roll); if (T.me) MV().stand(CBZ.player); else if (T.m && !T.m.dead) { if (T.m._svc === "aid") C.free(T.m); else { MV().stand(T.m, { instant: true }); C.let(T.m); } } }
    if (I.slab && I.slab.hands.length) { for (const h of I.slab.hands) { if (h.a === CBZ.player) own(false); else C.free(h.a); } I.slab.hands.length = 0; }
    if (I.b._inj === I) I.b._inj = null;
    const i = list.indexOf(I); if (i >= 0) list.splice(i, 1);
    if (I.slab && !dying) { I.slab.free = I.slab.free || 0.001; loose.push(I.slab); }
    if (I.b.char && I.b.char.body) I.b.char.body.scale.z = 1;
  }
  AID.close = (I) => { if (list.indexOf(I) >= 0) end(I); };
  const loose = [];                                         // slabs lying where they were dropped, till the match is over
  function injLate(I, dt) {
    // a hand to where it hurts, and the other one up when you come near
    const b = I.b, ch = b.char; if (!ch || b.dead || I.kind === "breath" || I.t < 1.6 || I.state !== "down" || (I.job && I.job.state === "work")) return;
    if (!(CBZ.rigEyePx ? CBZ.rigEyePx(ch) > 7 : true)) return;
    if (I.left < 14) return;                                // he has stopped moving
    const w = Math.min(1, (I.t - 1.6) / 0.8);
    woundAt(I, _p); _p.y += 0.04;
    const near = C.dist(b, CBZ.player.pos.x, CBZ.player.pos.z) < 13;
    I.wave = clamp((I.wave || 0) + (near ? dt : -dt) * 1.6, 0, 1);
    C.reach(ch, _p, I.side < 0 ? "l" : "r", 0.8 * w);
    if (I.wave > 0.02) {
      C.point(b, "chest", _q); _q.y += 0.72; _q.x += 0.16 * Math.sin(I.t * 4.2); _q.z += 0.16 * Math.cos(I.t * 3.3);
      C.reach(ch, _q, I.side < 0 ? "r" : "l", w * smooth(I.wave) * 0.95);
    }
  }

  /* ---- anybody near enough, brave enough, with nothing worse to do ------------- */
  let scan = 0;
  function bystanders(dt) {
    scan -= dt; if (scan > 0) return; scan = 0.7;
    for (const I of list) {
      if (I.state !== "down" || I.job || I.t < 11 || I.coming && !I.coming.dead && I.coming._svc === "aid") continue;
      if (C.danger(I.b.pos.x, I.b.pos.z) > 0.25) continue;
      if (I.kind === "pinned") { if (I.slab && I.slab.down && !I.slab.hands.length) { const L = C.near(I.slab.x, I.slab.z, 20, (b) => C.idle(b) && kind(b) > 0.45); if (L.length > 1) { startLift(I, L[0]); } } continue; }
      if (CBZ.player && !CBZ.player.dead && C.dist(I.b, CBZ.player.pos.x, CBZ.player.pos.z) < 5 && I.t < 24) continue;   // (you are standing over him)
      const L = C.near(I.b.pos.x, I.b.pos.z, 17, (b) => C.idle(b) && kind(b) > 0.55);
      if (!L.length) continue;
      const m = L[0]; if (!C.claim(m, "aid")) continue;
      I.coming = m; m._aidFor = I; m._aidGo = 0;
    }
  }
  const kind = (b) => b._kindN != null ? b._kindN : (b._kindN = b._savedBy ? 0.9 : h01(Math.round((b.reactivity || 0) * 997), Math.round((b.baseSpeed || 2) * 331), 0x1cb));
  function goers(dt) {
    for (const I of list) {
      const m = I.coming; if (!m || m._svc !== "aid" || m._aidFor !== I) continue;
      if (m.dead || !C.up(m) || C.danger(m.pos.x, m.pos.z) > 0.5 || I.done) { if (!I.job) { C.free(m); I.coming = null; } continue; }
      if (I.job) continue;
      woundAt(I, _p); m._aidGo += dt;
      const d = C.go(m, _p.x, _p.z, { speed: 3.4 });
      if (m._aidGo > 18) { C.free(m); I.coming = null; continue; }
      if (d < 1.7) { C.stop(m); C.hold(m); if (!AID.treat(m, I.b, { slow: m.inventory && m.inventory.medkit ? 1.1 : 1.7 })) { C.free(m); I.coming = null; } }
    }
    const L = CBZ.bots;
    for (let i = 0; i < L.length; i++) { const b = L[i]; if (b._letgo > 0 && (b._letgo -= dt) <= 0 && b._svc === "aid") C.free(b); }
  }

  /* ---- the ones you got to: they stay by you, and they come when it is you ----- */
  let fT = 0; const near = [];
  const fst = { who: null, t: 0, ph: "" };
  function friends(dt) {
    const P = CBZ.player; if (!P || P.dead) { if (fst.who) { C.free(fst.who); fst.who = null; } return; }
    // a friend with his hands on you
    if (fst.who) {
      const m = fst.who; fst.t += dt;
      const down = CBZ.body && CBZ.body.busy(C.playerActor());
      if (m.dead || !C.up(m) || C.danger(m.pos.x, m.pos.z) > 0.55 || fst.t > 14 || P.hp > 88) { C.free(m); fst.who = null; return; }
      const dx = P.pos.x - m.pos.x, dz = P.pos.z - m.pos.z, d = Math.hypot(dx, dz);
      if (fst.ph === "go") {
        C.go(m, P.pos.x - dx / (d || 1) * 0.62, P.pos.z - dz / (d || 1) * 0.62, { speed: 4 });
        if (d < 1.05) { C.stop(m); C.hold(m); fst.ph = "tend"; fst.t = 0; C.say(m, down ? "Stay with me. Up you come." : "Hold still. My turn.", 2.4); if (down && P.stun > 0.4) P.stun = 0.4; }
      } else {
        m.group.rotation.y += MV().wrap(Math.atan2(dx, dz) - m.group.rotation.y) * Math.min(1, dt * 6);
        C.pose(m, dt, 0);
        if (d > 1.7) { C.let(m); fst.ph = "go"; return; }
        P.hp = Math.min(90, P.hp + 11 * dt);
        if (fst.t > 1.5 && !fst.dressed) { fst.dressed = true; if (CBZ.vitals && CBZ.vitals.dress) { try { CBZ.vitals.dress(P, { blood: 0.2 }); } catch (e) {} } if (CBZ.sfxAt) CBZ.sfxAt("cloth", m.pos.x, m.pos.z); }
        if (fst.t > 3.6) { fst.dressed = false; C.free(m); fst.who = null; }
      }
      return;
    }
    fT -= dt; if (fT > 0) return; fT = 0.5;
    if (P.hp < 55) {
      let best = null, bd = 32;
      for (const b of AID.friends) if ((C.idle(b) || b._svc === "friend") && C.danger(b.pos.x, b.pos.z) < 0.3) { const d = C.dist(b, P.pos.x, P.pos.z); if (d < bd) { bd = d; best = b; } }
      if (best) { best._svc = null; if (C.claim(best, "tend")) { fst.who = best; fst.t = 0; fst.ph = "go"; fst.dressed = false; return; } }
    }
    // and otherwise two or three of them just keep near you
    let n = 0; near.length = 0;
    for (const b of AID.friends) {
      if (b.dead || CBZ.bots.indexOf(b) < 0) { AID.friends.delete(b); continue; }
      const mine = b._svc === "friend";
      if (!mine && !C.idle(b)) continue;
      const d = C.dist(b, P.pos.x, P.pos.z), hot = C.danger(b.pos.x, b.pos.z) > 0.2 || C.shut();
      if (hot || d > 45 || n >= 3) { if (mine) C.free(b); continue; }
      if (!C.claim(b, "friend")) continue;
      const a = CBZ.playerChar.group.rotation.y + Math.PI + (n === 0 ? 0.5 : n === 1 ? -0.5 : 0), r = 2.4 + n * 0.5;
      const x = P.pos.x + Math.sin(a) * r, z = P.pos.z + Math.cos(a) * r;
      if (C.dist(b, x, z) > 1.3) C.go(b, x, z, { speed: d > 7 ? 4.2 : 2.6, face: CBZ.playerChar.group.rotation.y }); else if (b._errand) { b._errand.face = Math.atan2(P.pos.x - b.pos.x, P.pos.z - b.pos.z); }
      n++;
    }
  }
  function friendLate() {
    const m = fst.who; if (!m || fst.ph !== "tend" || !m.char) return;
    const ch = m.char, V = CBZ.verbs, w = Math.min(1, fst.t / 0.4);
    if (!V || !V.contactPoint) return;
    if (!V.contactPoint(CBZ.playerChar, "upperArmL", _l) || !V.contactPoint(CBZ.playerChar, "upperArmL", _r)) return;
    const s = Math.sin(fst.t * 5.2); _l.y -= 0.06; _r.y += 0.05 + 0.04 * s; _r.x += 0.04 * Math.cos(fst.t * 5.2);
    ch.body.rotation.x += 0.12 * w; ch.group.updateMatrixWorld(true);
    C.reach(ch, _l, "l", w); C.reach(ch, _r, "r", w);
  }

  /* ---- what your hands can do for him (systems/handverbs.js asks) --------------- */
  const treatVerb = { id: "treat", label: "Bandage", fn: (t) => AID.playerTreat(t) };
  const sets = {};
  let cardOf = null;
  AID.playerTreat = function (t) {
    const b = t && t._inj ? t : cardOf, I = b && b._inj, P = CBZ.player;
    if (!I || I.state !== "down" || P.dead) return false;
    if (CBZ.heldItem && CBZ.heldItem.current && CBZ.heldItem.current() && CBZ.heldItem.clear) { try { CBZ.heldItem.clear(); } catch (e) {} }
    if (I.kind === "pinned") return startLift(I, P);
    const kit = CBZ.survKit && CBZ.survKit.spend ? CBZ.survKit.spend(I.kind) : false;
    return AID.treat(P, b, { kit, slow: kit ? 1 : 1.45 });
  };
  function hook() {
    const H = CBZ.handVerbs; if (!H || !H.games || H.games.survival) return;
    H.games.survival = {
      downSet(t, base) {
        const I = t && t._inj; cardOf = t;
        if (!I || I.job || (I.slab && !I.slab.free && I.slab.hands.some((h) => h.a === CBZ.player))) return null;
        const v = AID.verbFor(I); if (!v) return null;
        treatVerb.label = v;
        if (I.kind === "pinned") return sets.pin || (sets.pin = [treatVerb]);
        return sets.one || (sets.one = [treatVerb].concat(base));
      },
    };
  }

  /* ---- the clock ----------------------------------------------------------------- */
  C.onMatch(function () {
    own(false);
    for (const I of list) { if (I.slab) loose.push(I.slab); if (I.sp && I.sp.parent) I.sp.parent.remove(I.sp); if (I.b) I.b._inj = null; }
    for (const s of loose) if (s.m.parent) s.m.parent.remove(s.m);
    loose.length = list.length = jobs.length = 0; clock = 0;
    AID.friends.clear(); AID.saved.length = 0; AID.lostN = AID.byYou = 0; fst.who = null;
    hook();
  });
  const FAKE = { slab: null };                                // (slabTick reads a case; these have none left)
  CBZ.onUpdate(24.2, function (dt) {
    if (!C.on()) return;
    clock += dt;
    for (let i = list.length - 1; i >= 0; i--) injTick(list[i], dt);
    for (let i = jobs.length - 1; i >= 0; i--) jobTick(jobs[i], dt);
    for (let i = loose.length - 1; i >= 0; i--) if (!loose[i].set) { FAKE.slab = loose[i]; slabTick(FAKE, dt); slabFall(FAKE, dt); }
    if (owned && !list.some((I) => I.slab && I.slab.hands.some((h) => h.a === CBZ.player))) own(false);
    bystanders(dt); goers(dt); friends(dt);
  });
  C.late(function (dt) {
    for (let i = 0; i < list.length; i++) { injLate(list[i], dt); if (list[i].slab) liftLate(list[i]); }
    for (let i = 0; i < jobs.length; i++) jobLate(jobs[i]);
    friendLate();
  });
  // leaving the game with your hands under a slab does not leave you there
  CBZ.onAlways && CBZ.onAlways(52.2, function () { if (owned && !(C.on() && g.state === "playing")) own(false); });
})();
