/* ============================================================
   modes/surv_aid.js: CBZ.survAid, WHAT IS WRONG WITH HIM, AND THE HANDS THAT MEND IT.

   One wound on one person (b._inj), for the whole island: the crowd, the
   ambulance crew, the camp, the boat and you all read the same one.

     bleed    cut open: he holds it, it soaks through, and it is a couple of
              minutes. A dressing.
     leg      broken: he is not going anywhere. A splint.
     cold     chilled through. A blanket, and somebody's hands.
     breath   pulled out of the water, or found in the smoke: flat on his back
              and not breathing. Hands on the breastbone.

   A light one is a cut or a sprain: he sits with it a while and gets up by
   himself, and somebody's hands make it shorter and the limp smaller.

   HOW HE SITS WITH IT, who has the nerve to come, dragging him clear, digging
   him out and walking him away with an arm over a shoulder are
   entities/survivorlife.js's (hurtSit, offer, trap, carry). This file is the
   wound: how long he has, what it does to him, and treat(): kneel beside him,
   hands to the place (measured off his own body), the work a beat at a time.
   Nothing is instant and nothing is a dice roll: how long he has left is a
   clock that started when he was hit.

   WHAT YOU DID IS REMEMBERED. Somebody you got to follows you for a while,
   comes when you shout for hands, and kneels down by YOU when you are the one
   on the ground (modes/surv_camp.js and surv_evac.js read the same list: who
   sits with whom, who was got off the island).

   API: hurt(actor, cause, imp, kind, light) · treat(medic, patient, o) ·
        playerTreat(b) · verbFor(I) · line(I) · credit(b, who) · close(I) ·
        woundAt(I, out) · list · friends · saved · helped() · lost() · busy()
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, C = CBZ && CBZ.survCrew;
  if (!C) return;
  const clamp = C.clamp, smooth = C.smooth;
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
    const roll = new THREE.CylinderGeometry(0.034, 0.034, 0.075, 10); roll._shared = true;
    return (G = { roll, box, gauze: mat(0xeae5d8), wood: mat(0xb08d5f) });
  }

  /* ---- who is hurt, and how ------------------------------------------------- */
  const LINE = {
    bleed: ["I'm bleeding! Somebody!", "Over here! I'm cut bad!", "Please, it won't stop."],
    leg: ["My leg! I can't get up!", "Don't leave me here!", "Help! It's broken!"],
    cold: ["So cold...", "I can't feel my hands."],
  };
  const THANKS = ["Thank you. Thank you.", "I thought that was it.", "You came back for me.", "I owe you one.", "I'm with you. Lead on."];
  const SITS = { bleed: 1, leg: 1, cold: 1 };                // (and the other one lies there)
  AID.line = (I) => { const L = LINE[I.kind]; return L ? L[(h01(I.b.pos.x, Math.floor(clock), 5) * L.length) | 0] : null; };
  function sort(b, why) {
    const k = h01(Math.round(b.pos.x * 7), Math.round(b.pos.z * 7), 0x41d);
    why = String(why || "");
    if (/drown|swept|sea|wave|flood|under water|tsunami|surf/i.test(why)) return "breath";
    if (/smoke|ash|gas|fume|chok/i.test(why)) return "breath";
    if (/cold|froz|freez|blizzard|exposure|snow/i.test(why)) return "cold";
    if (/crush|collaps|rubble|building|debris|quake|roof|wall|boulder/i.test(why)) return k < 0.6 ? "leg" : "bleed";
    if (/burn|fire|flame|lava|scald|meteor|blast|glass|hail/i.test(why)) return k < 0.75 ? "bleed" : "leg";
    return k < 0.45 ? "bleed" : "leg";
  }
  const LEFT = { bleed: 165, leg: 600, breath: 100, cold: 190 };
  const L0 = () => CBZ.survLife || null;
  AID.hurt = function (b, why, imp, kind, light) {
    if (!C.on() || !b || b.dead || b.isPlayer || b._inj || b === C.playerActor() || CBZ.bots.indexOf(b) < 0) return null;
    if (b._ride || b._boat || b.life && b.life.act && b.life.act.k === "pinned") return null;
    let n = 0; for (const i of list) if (!!i.light === !!light && i.state !== "treated") n++;
    if (n >= MAX) return null;
    if (!kind) { kind = sort(b, why); if (light && kind === "breath") kind = "bleed"; }
    const I = { b, kind, light: !!light, lying: !SITS[kind], t: 0, state: "wait", left: light ? 17 + 10 * h01(b.pos.x, b.pos.z, 0x6b) : LEFT[kind], side: h01(Math.round(b.pos.x * 3), Math.round(b.pos.z * 3), 0x77) < 0.5 ? -1 : 1,
      zone: "", by: null, coming: null, done: false, imp: imp || null };
    b._inj = I; list.push(I);
    return I;
  };
  // it has him: down with it, where it caught him
  function settle(I) {
    const b = I.b, L = b.life;
    if (b._svc) C.free(b); else { C.stop(b); C.let(b); }
    I.state = "down"; I.t = 0;
    if (I.kind === "leg") I.zone = I.side < 0 ? "shinL" : "shinR";
    if (I.kind === "bleed") {
      I.zone = ["thighL", "thighR", "forearmL", "ribsR"][(h01(b.pos.x, b.pos.z, 0x99) * 4) | 0];
      if (/L$/.test(I.zone)) I.side = -1; else I.side = 1;
      const VT = CBZ.vitals;
      if (VT && VT.wound) {
        const z = I.zone === "thighL" ? "legL" : I.zone === "thighR" ? "legR" : I.zone === "forearmL" ? "armL" : "abdomen";
        try {
          VT.wound(b, { kind: "slash", zone: z, noKill: true });
          const R = VT.of(b), bl = R.bleeds[R.bleeds.length - 1];
          if (bl) { bl.rate = bl.rate0 = I.light ? 0.0008 : 0.0025; bl.tau = I.light ? 40 : 9999; bl.artery = false; }
        } catch (e) {}
      }
    }
    if (L && I.kind !== "breath" && I.kind !== "cold") { L.limpSide = I.side; if (!I.light) L.limp = Math.max(L.limp, I.kind === "leg" ? 0.9 : /thigh/.test(I.zone) ? 0.6 : 0.2); }
    if (I.lying) {
      // carried over backward by it: he ends on his back, where he can be got at
      const y = b.group.rotation.y;
      if (CBZ.body && CBZ.body.knockdown) CBZ.body.knockdown(b, { dir: { x: -Math.sin(y), z: -Math.cos(y) }, force: 2.2, t: 999, forceDown: true });
      if (b._phys) b._phys.down = 999;
    } else sitDown(I);
  }
  function sitDown(I) { const K = L0(); I.loose = 0; if (K && I.b.life && !K.isHurt(I.b)) K.hurtSit(I.b, { again: true, wait: 1.5 }); }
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

  // is he pushing the stick (or the keys): he wants out of this
  function wantsOut() {
    const k = CBZ.keys || {}, t = CBZ.touchStickAxis && CBZ.touchStickAxis();
    if (k.w || k.a || k.s || k.d || k.arrowup || k.arrowdown || k.arrowleft || k.arrowright) return true;
    return !!(t && Math.abs(t.x) + Math.abs(t.y) > 0.35);
  }
  AID.busy = () => jobs.some((T) => T.me);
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
  AID.verbFor = function (I) { return !I || I.done || I.state !== "down" ? "" : { bleed: "Bandage", leg: "Splint", breath: "CPR", cold: "Blanket" }[I.kind]; };
  AID.treat = function (m, b, o) {
    const I = b && b._inj; if (!I || I.done || I.state !== "down" || I.job) return false;
    const me = m === CBZ.player;
    if (!me && !C.up(m) || !I.lying && !(L0() && L0().isHurt(b))) return false;       // (he is on somebody's shoulder, or crawling)
    woundAt(I, _p); C.lieDir(b, _d);
    // his near side, square on
    const mp = m.pos, sx = _d.z, sz = -_d.x, sd = (mp.x - _p.x) * sx + (mp.z - _p.z) * sz >= 0 ? 1 : -1;
    const back = 0.44, x = _p.x + sx * sd * back, z = _p.z + sz * sd * back;
    if (Math.hypot(mp.x - x, mp.z - z) > 5) return false;
    if (!me && m._svc !== "medic" && !C.claim(m, "aid")) return false;
    const T = { m, I, b, me, ph: 0, t: 0, slow: ((o && o.slow) || 1) * (I.light ? 0.7 : 1), kit: !!(o && o.kit), then: (o && o.then) || null, state: "go", all: 0, done: 0, sd };
    for (const q of BEATS[I.kind]) T.all += q[1];
    const ok = MV().kneel(m, { at: { x, z }, look: { x: _p.x, z: _p.z }, onDone() { T.state = "work"; }, onAbort() { T.state = "off"; } });
    if (!ok) { if (!me && m._svc === "aid") C.free(m); return false; }
    if (!me) C.hold(m);
    I.job = T; I.sd = sd; jobs.push(T);
    return true;
  };
  // who did it for him. Yours count once each, and they do not forget it
  AID.credit = function (b, who) {
    if (!b || !who) return;
    if (who !== CBZ.player) { b._savedBy = who; return; }
    b._savedBy = CBZ.player; AID.friends.add(b);
    if (AID.saved.indexOf(b) < 0) { AID.saved.push(b); AID.byYou++; }
  };
  // off his knees, and then whatever he was going to do next (walk him out of here)
  const rising = [];
  function getUp(m, then, ok) { MV().stand(m); rising.push({ m, t: 1.3, then, ok }); }
  function riseTick(dt) {
    for (let i = rising.length - 1; i >= 0; i--) {
      const R = rising[i], m = R.m; R.t -= dt;
      const own = m._svc === "aid" || m._svc === "medic";
      if (own && !m.dead) C.pose(m, dt, 0);
      if (R.t > 0 && own && C.up(m) && (MV().posture(m) !== "stand" || MV().busy(m))) continue;
      rising.splice(i, 1);
      if (m._svc === "medic") C.let(m); else if (m._svc === "aid") C.free(m);
      if (R.then && C.up(m)) R.then(R.ok);
    }
  }
  function letHim(m) { if (m._svc === "aid") C.free(m); else { MV().stand(m, { instant: true }); C.let(m); } }
  function finish(T, ok, hot) {
    const I = T.I, b = T.b, m = T.m;
    I.job = null; const i = jobs.indexOf(T); if (i >= 0) jobs.splice(i, 1);
    if (T.roll && T.roll.parent) T.roll.parent.remove(T.roll);
    if (b.char && b.char.body) b.char.body.scale.z = 1;
    if (T.me) { if (MV().posture(m) !== "stand") MV().stand(m); }
    else if (!m.dead) { if (C.up(m) && !hot) getUp(m, T.then, ok); else letHim(m); }                // (hot: he drops it and runs)
    if (!ok) return;
    AID.credit(b, m);
    I.state = "treated"; I.t = 0; I.done = true; I.by = m;
    b.hp = I.light ? Math.min(100, (b.hp || 0) + (T.kit ? 34 : 18)) : Math.max(b.hp || 0, 52);
    const VT = CBZ.vitals, L = b.life;
    if (I.kind === "leg") splint(I);
    if (I.kind === "bleed" && VT && VT.dress) { try { VT.dress(b, { blood: 0.25 }); } catch (e) {} }
    // what it leaves him with: a splint is a limp for the rest of the match, a cut in the leg most of one
    if (L) { const k = I.kind === "leg" ? (I.light ? 0.15 : 0.55) : /thigh/.test(I.zone) ? (I.light ? 0.1 : 0.28) : 0; L.limpSide = I.side; L.lame = Math.max(L.lame || 0, I.light ? 0 : k); L.limp = Math.max(L.lame, k); L.hp = b.hp; }
    if (I.kind === "cold") b._blzCold = Math.min(b._blzCold || 0, 0.2);
    // (you are getting up: he waits for your shoulder, if he is going to need one)
    I.up = I.kind === "breath" ? 3.2 : I.light ? 1.2 : I.kind === "leg" ? 9 : T.me ? 5 : 2.2;
    if (I.kind === "breath") { if (CBZ.cough) { try { CBZ.cough(1, false, C.dist(b, CBZ.player.pos.x, CBZ.player.pos.z)); } catch (e) {} } }
    I.thank = 1.0;
  }
  const splints = [];                                        // (on rigs that will be somebody else next match)
  function splint(I) {
    const K = geo(), s = I.b.char.low && (I.side < 0 ? I.b.char.low.ll : I.b.char.low.rl); if (!s || I.sp) return;
    const n = new THREE.Group();
    for (const x of [-0.075, 0.075]) { const w = new THREE.Mesh(K.box(0.018, 0.42, 0.06), K.wood); w.position.set(x, -0.2, 0); n.add(w); }
    for (const y of [-0.06, -0.2, -0.33]) { const c = new THREE.Mesh(wrapGeo(), K.gauze); c.position.y = y; c.scale.set(0.088, 0.05, 0.074); n.add(c); }
    s.add(n); I.sp = n; splints.push(n); I.b.char._aidOn = true;
  }
  let WG = null;
  function wrapGeo() { if (!WG) { WG = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true); WG._shared = true; } return WG; }
  function jobTick(T, dt) {
    const m = T.m, I = T.I, b = T.b;
    const post = MV().posture(m);
    if (b.dead || m.dead || I.state !== "down" || T.state === "off" || !I.lying && !(L0() && L0().isHurt(b))) return finish(T, false);
    if (!T.me && !C.held(m)) { C.hold(m); }
    if (!T.me && (CBZ.body.busy(m) || C.danger(m.pos.x, m.pos.z) > 0.55)) return finish(T, false, true);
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
    if (B[0] === "wrapup" && T.u > 0.5 && !I.blanket) { I.blanket = b.char._aidOn = true; if (CBZ.wornKit) { try { CBZ.wornKit.wear(b.char, "blanket"); } catch (e) {} } if (CBZ.sfxAt) CBZ.sfxAt("cloth", at.x, at.z, { volume: 0.6 }); }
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
    ch.body.rotation.x += (lean - ch.body.rotation.x) * w; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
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
  /* ---- what each of them does while he waits, and after ------------------------ */
  function injTick(I, dt) {
    const b = I.b;
    I.t += dt;
    if (b.dead) { if (!I.done) AID.lostN++; end(I); return true; }
    const p = b._phys;
    const K = L0(), a = b.life && b.life.act, wet = C.wet(b.pos.x, b.pos.z);
    if (I.state === "wait") {
      // whatever threw him has to finish with him first; nobody sits down in water
      if (I.lying ? wet > 0.55 || b.swim : wet > 0.3 || b.swim) { if (I.t > 70) { end(I); return true; } return false; }
      if (p && (p.air || !I.lying && p.down > 0) || I.t < 0.35 || !I.lying && !C.up(b)) return false;
      settle(I); return false;
    }
    if (I.state === "down") {
      if (I.lying) { if (p && !p.heldBy && !p.air) p.down = Math.max(p.down, 999); }
      else if (!a && !b._aboard && C.up(b) && !b.swim && wet < 0.3) {
        // he got up and ran for it with it, or was thrown down again: it does not let him get far
        I.loose = C.danger(b.pos.x, b.pos.z) < 0.3 ? (I.loose || 0) + dt : 0;
        if (I.loose > (I.kind === "leg" ? 0.4 : 2.5)) sitDown(I);
      }
      if (I.coming && (I.coming.dead || !(I.coming.life && I.coming.life.go))) I.coming = null;
      if (!I.job) I.left -= dt;
      if (I.left <= 0) {
        if (I.light) { end(I); if (K && K.isHurt(b)) K.stop(b); return true; }        // (it was not much: he gets up with it)
        AID.lostN++; end(I); CBZ.surv.killBot(b, null, "nobody came"); return true;
      }
      return false;
    }
    // treated: he gets his breath, he gets up (or is got up), he goes where the others are
    if (I.state === "treated") {
      if (I.thank > 0 && (I.thank -= dt) <= 0 && I.by === CBZ.player) C.say(b, THANKS[(h01(b.pos.x, b.pos.z, 9) * THANKS.length) | 0], 2.8);
      if (a && (a.k === "carried" || a.k === "dragged")) { end(I); return true; }
      if (I.t < I.up || I.keep) { if (I.lying && p) p.down = Math.max(p.down, 1); return false; }
      if (K && K.isHurt(b)) { if (a.by && I.t < I.up + 5) return false; K.stop(b); return false; }
      if (p && p.down > 0.05) p.down = 0.05;
      if (C.up(b) && !(b.life && b.life.act)) {
        if (!I.light) b.hp = Math.max(b.hp, 58);
        end(I);
        // off to the lawn by the church, unless it is you he is going with
        if (CBZ.survCamp && CBZ.survCamp.send && (I.by !== CBZ.player || b.life && b.life.lame > 0.4)) CBZ.survCamp.send(b, 1);
        return true;
      }
    }
    return false;
  }
  function end(I) {
    if (I.job) { const T = I.job; I.job = null; const i = jobs.indexOf(T); if (i >= 0) jobs.splice(i, 1); if (T.roll && T.roll.parent) T.roll.parent.remove(T.roll); if (T.me) MV().stand(CBZ.player); else if (T.m && !T.m.dead) { if (C.up(T.m)) getUp(T.m, null, false); else letHim(T.m); } }
    if (I.b._inj === I) I.b._inj = null;
    const i = list.indexOf(I); if (i >= 0) list.splice(i, 1);
    if (I.b.char && I.b.char.body) I.b.char.body.scale.z = 1;
  }
  AID.close = (I) => { if (list.indexOf(I) >= 0) end(I); };
  function injLate(I, dt) {
    // a hand to where it hurts, and the other one up when you come near
    const b = I.b, ch = b.char; if (!ch || b.dead || I.lying || I.kind === "cold" || I.t < 1.6 || I.state !== "down" || (I.job && I.job.state === "work") || !(L0() && L0().isHurt(b))) return;
    if (!(CBZ.rigEyePx ? CBZ.rigEyePx(ch) > 7 : true)) return;
    if (I.left < 14 && !I.light) return;                    // he has stopped moving
    const w = Math.min(1, (I.t - 1.6) / 0.8), arm = I.zone === "forearmL" ? "r" : I.zone === "ribsR" ? "l" : I.side < 0 ? "l" : "r", other = arm === "l" ? "r" : "l";
    const near = C.dist(b, CBZ.player.pos.x, CBZ.player.pos.z) < 13;
    I.wave = clamp((I.wave || 0) + (near && !I.light ? dt : -dt) * 1.6, 0, 1);
    if (I.kind === "bleed") { woundAt(I, _p); _p.y += 0.04; C.reach(ch, _p, arm, 0.8 * w); }      // (with a leg he has it by the knee already)
    if (I.wave > 0.02) {
      C.point(b, "chest", _q); const y = b.group.rotation.y; _q.y += 0.62; _q.x += Math.sin(y) * 0.25 + 0.16 * Math.sin(I.t * 4.2); _q.z += Math.cos(y) * 0.25 + 0.16 * Math.cos(I.t * 3.3);
      C.reach(ch, _q, other, w * smooth(I.wave) * 0.95);
    }
  }

  /* ---- the ones you got to: they stay by you, and they come when it is you ----- */
  let fT = 0;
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
    // you are down on your knees at a slab, shouting: they come and get hold of it (survivorlife.js help)
    const you = L0() && L0().me().life.act;
    if (you && you.k === "dig") { for (const b of AID.friends) if (b._svc === "friend") C.free(b); return; }
    // and otherwise two or three of them just keep near you
    let n = 0;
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
    ch.body.rotation.x += 0.12 * w; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch); ch.group.updateMatrixWorld(true);
    C.reach(ch, _l, "l", w); C.reach(ch, _r, "r", w);
  }

  /* ---- yours (entities/survivorlife.js puts the verb on the card) ------------------ */
  AID.playerTreat = function (b) {
    const I = b && b._inj, P = CBZ.player;
    if (!I || I.state !== "down" || I.job || P.dead) return false;
    if (CBZ.heldItem && CBZ.heldItem.current && CBZ.heldItem.current() && CBZ.heldItem.clear) { try { CBZ.heldItem.clear(); } catch (e) {} }
    const kit = CBZ.survKit && CBZ.survKit.spend ? CBZ.survKit.spend(I.kind) : false;
    return AID.treat(P, b, { kit, slow: kit ? 1 : 1.45 });
  };

  /* ---- the clock ----------------------------------------------------------------- */
  C.onMatch(function () {
    for (const I of list) if (I.b) I.b._inj = null;
    for (const T of jobs) { if (T.roll && T.roll.parent) T.roll.parent.remove(T.roll); if (T.me) MV().stand(CBZ.player, { instant: true }); }
    for (const n of splints) if (n.parent) n.parent.remove(n);
    splints.length = list.length = jobs.length = rising.length = 0; clock = 0;
    AID.friends.clear(); AID.saved.length = 0; AID.lostN = AID.byYou = 0; fst.who = null;
  });
  CBZ.onUpdate(24.2, function (dt) {
    if (!C.on()) return;
    clock += dt;
    for (let i = list.length - 1; i >= 0; i--) injTick(list[i], dt);
    for (let i = jobs.length - 1; i >= 0; i--) jobTick(jobs[i], dt);
    riseTick(dt); friends(dt);
  });
  C.late(function (dt) {
    for (let i = 0; i < list.length; i++) injLate(list[i], dt);
    for (let i = 0; i < jobs.length; i++) jobLate(jobs[i]);
    friendLate();
  });
})();
