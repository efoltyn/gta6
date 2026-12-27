/* ============================================================
   modes/surv_medics.js: THE AMBULANCE CREW OF THE ISLAND.

   Two of the hundred, in blues, with a real ambulance at the kerb by the camp
   (surv_camp.js bay). They look at who is hurt (surv_aid.js list), take the
   one who has least time left, and go:

     by the cab doors in, down the streets with the siren, out backward down
     the step; one runs to him with the bag and does what anybody would do
     there (survAid.treat, only faster); the other opens the tail, draws the
     trolley out walking backward, lets its legs down, goes round it and
     pushes it to him, lets it down beside him; he is got up on to it; back,
     feet first or head first as it comes, up over the sill; the doors; the
     streets; the lawn; off it on to his own feet and a cot.

   THE TROLLEY IS THE COT OUT OF THE AMBULANCE (emergencykit's emg_cot group is
   taken out and this one runs in its place), and it only ever moves because
   somebody has hold of its bar.

   IT CAN GO WRONG. With the danger on top of them they are two people who
   run; the trolley stays where it was left, and they come back for it. The
   ambulance can be drowned, crushed or thrown: then they work on foot.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, C = CBZ && CBZ.survCrew;
  if (!C) return;
  const clamp = C.clamp, smooth = C.smooth, MV = () => CBZ.moves, AID = () => CBZ.survAid;
  const M = CBZ.survMedics = { T: null, crew: [], state: "off", t: 0, I: null, R: null, wait: 0, p: null, told: false };

  /* ---- the trolley ------------------------------------------------------------
     Its own frame: +z is the head end, a push bar at each end. `end` is the
     end somebody is pushing from (-1 = the foot, he walks toward its head). */
  const UP = 0.78, LOW = 0.44, BAR = 1.17, ARM = 0.47;         // frame height, let down, bar from the middle, body behind the bar
  const IN = { x: 0.12, z: -2.06, y: 1.51 };                    // where it stands in the box: 0.53 over the 0.98 m floor
  const OUTZ = -5.9;                                            // its middle, drawn clear of the tail, room for him between
  function trolleyMesh() {
    const fr = 0xe2b21c, al = 0xc9ced2, pad = 0x2b3a55, sh = 0xe8ebec, rub = 0x202224;
    const B = C.build();
    B.box(0.56, 0.05, 1.92, 0, 0, 0, fr); B.box(0.53, 0.09, 1.86, 0, 0.065, 0, pad); B.box(0.51, 0.02, 1.28, 0, 0.118, -0.2, sh); B.box(0.45, 0.07, 0.30, 0, 0.135, 0.74, sh);
    for (const s of [-1, 1]) {
      B.rod(0.012, s * 0.30, 0.24, -0.34, s * 0.30, 0.24, 0.34, al); for (const z of [-0.34, 0.34]) B.rod(0.011, s * 0.30, 0.0, z, s * 0.30, 0.24, z, al);
      for (const e of [-1, 1]) B.rod(0.014, s * 0.23, 0.0, e * 0.94, s * 0.23, 0.06, e * BAR, al);
    }
    for (const e of [-1, 1]) B.rod(0.018, -0.25, 0.06, e * BAR, 0.25, 0.06, e * BAR, rub);
    // the straps, over the sheet
    for (const z of [-0.45, 0.28]) B.box(0.55, 0.006, 0.055, 0, 0.131, z, 0x8a1f24);
    const top = B.mesh(), L = C.build();
    // the legs: an X either side, scaled down as it is let down (1 = the frame at UP)
    for (const s of [-1, 1]) {
      L.rod(0.015, s * 0.24, 0, -0.72, s * 0.24, -UP + 0.07, 0.62, al); L.rod(0.015, s * 0.24, 0, 0.72, s * 0.24, -UP + 0.07, -0.62, al);
      for (const e of [-1, 1]) L.cyl(0.062, 0.035, s * 0.24, -UP + 0.062, e * 0.64, rub, 0, 0, Math.PI / 2);
    }
    for (const e of [-1, 1]) L.rod(0.010, -0.24, -UP + 0.10, e * 0.64, 0.24, -UP + 0.10, e * 0.64, al);
    const legs = L.mesh(), n = new THREE.Group(); n.add(top); n.add(legs); n.legs = legs;
    return n;
  }
  const _t = { x: 0, z: 0 }, _d = { x: 0, z: 0 }, _s = new THREE.Vector3(), _p = new THREE.Vector3();
  const bed = { x: 0, y: 0, z: 0, hx: 0, hz: 1, len: 1.95, top: 0, kind: "stretcher" }, _lp = { x: 0, y: 0, z: 0 };
  function bedOf(R) { bed.x = R.x; bed.z = R.z; bed.hx = Math.sin(R.yaw); bed.hz = Math.cos(R.yaw); bed.y = C.ground(R.x, R.z); bed.top = R.y + 0.125; return bed; }
  // where a man stands to push it from this end
  function barSpot(R, end, out) { const k = end * (BAR + ARM); out.x = R.x + Math.sin(R.yaw) * k; out.z = R.z + Math.cos(R.yaw) * k; return out; }
  const pushYaw = (R, end) => R.yaw + (end < 0 ? 0 : Math.PI);
  function letGo(R) { R.who = null; }
  function takeBar(R, b, end) { R.who = b; R.end = end; }

  function trolleyTick(dt) {
    const R = M.R, T = M.T; if (!R) return;
    const by = R.who;
    if (by && (by.dead || !C.up(by) || by._svc !== "medic")) R.who = null;
    // let down beside somebody, or up again for the road
    R.low += clamp((R.wantLow || 0) - R.low, -1.1 * dt, 1.1 * dt);
    const inTruck = T.car && T.car.group;
    if (R.st === "in" || R.st === "slide") {
      if (!T.ok()) { R.st = "road"; R.y = null; R.slideCb = null; }
      else {
        if (R.st === "slide") {
          /* k: 0 on the road behind her, 1 home. The first third is the lift
             (its frame up to the height of the floor), the rest is the run in. */
          R.k = clamp(R.k + R.dir * dt / 2.9, 0, 1);
        }
        const v = smooth(clamp(R.k / 0.34, 0, 1)), u = smooth(clamp((R.k - 0.3) / 0.7, 0, 1)), gy = T.car.group.position.y;
        T.at(IN.x, OUTZ + (IN.z - OUTZ) * u, _t);
        const q = R.st === "slide" ? Math.min(1, dt * 12) : 1;             // (he never stopped her exactly square: it comes round as it goes in)
        R.x += (_t.x - R.x) * q; R.z += (_t.z - R.z) * q; R.yaw += MV().wrap(T.yaw() + R.inYaw - R.yaw) * q;
        const road = C.ground(R.x, R.z) + UP; R.y = road + (gy + IN.y - road) * v;
        R.leg = 1 - 0.32 * smooth(clamp((R.k - 0.24) / 0.2, 0, 1));
        // whoever has it walks with it, facing her tail the whole way
        const w = R.who;
        if (w && R.st === "slide") {
          const e = R.inYaw === 0 ? -1 : 1; R.end = e; barSpot(R, e, _t);
          const vx = Math.hypot(w.pos.x - _t.x, w.pos.z - _t.z) / Math.max(dt, 1e-3);
          w.pos.x += (_t.x - w.pos.x) * Math.min(1, dt * 14); w.pos.z += (_t.z - w.pos.z) * Math.min(1, dt * 14); w.pos.y = C.ground(w.pos.x, w.pos.z);
          w.group.rotation.y += MV().wrap(T.yaw() - w.group.rotation.y) * Math.min(1, dt * 9);
          C.pose(w, dt, Math.min(1.4, vx * 0.5));
        }
        if (R.st === "slide" && (R.dir > 0 ? R.k >= 1 : R.k <= 0)) { R.st = R.dir > 0 ? "in" : "road"; const f = R.slideCb; R.slideCb = null; if (f) f(); }
      }
    } else if (by && !R.held) {
      // pushed: it goes where his hands go, and its nose swings a little behind them
      const want = by.group.rotation.y + (R.end < 0 ? 0 : Math.PI);
      // (two meters of it does not spin on its wheels: he leans on the bar and steps round with it, and only then walks off)
      const off = MV().wrap(want - R.yaw); R.yaw += clamp(off * Math.min(1, dt * 6.5), -1.7 * dt, 1.7 * dt);
      if (Math.abs(off) > 0.35) { if (by._errand) by._errand.speed = Math.min(by._errand.speed, 0.7); by.group.rotation.y = pushYaw(R, R.end) + clamp(off, -0.5, 0.5); }
      const k = -R.end * (BAR + ARM);
      R.x = by.pos.x + Math.sin(R.yaw) * k; R.z = by.pos.z + Math.cos(R.yaw) * k;
      if (by.speed > 0.4 && (R.snd = (R.snd || 0) - dt) <= 0) { R.snd = 0.62; if (CBZ.sfxAt) CBZ.sfxAt("metal_hit", R.x, R.z, { volume: 0.05, pitch: 1.8 }); }
    }
    if (R.st === "road") { const y = C.ground(R.x, R.z) + UP - (UP - LOW) * smooth(R.low); R.y = R.y == null ? y : R.y + (y - R.y) * Math.min(1, dt * 14); R.leg = (R.y - C.ground(R.x, R.z)) / UP; }
    R.n.position.set(R.x, R.y, R.z); R.n.rotation.set(0, R.yaw, 0); R.n.legs.scale.y = Math.max(0.3, R.leg);
    // whoever is on it goes with it
    const p = R.pat;
    if (p) {
      if (p.dead || p._svc !== "patient") { R.pat = null; return; }
      const L = MV().liePlace(p, bedOf(R), _lp);
      if (!C.held(p)) C.hold(p);
      p.pos.set(L.x, L.y, L.z); p.group.rotation.set(0, Math.atan2(bed.hz, -bed.hx), Math.PI / 2);
      p.char.sitting = false; if (!p.char.lying) p.char.lying = { back: true, flat: true, phase: 0, fold: false, vary: 0.4 };
      C.pose(p, dt, 0);
      if (p.hp < 90) p.hp += 1.5 * dt;
    }
  }
  // off it: he is on his own again where he lies
  function tipOff(R) {
    const p = R.pat; if (!p) return null; R.pat = null;
    p.char.lying = null; const y = R.yaw; p.group.rotation.set(0, y + Math.PI / 2, 0);
    p.pos.set(R.x + Math.cos(y) * 0.62, 0, R.z - Math.sin(y) * 0.62); p.pos.y = C.ground(p.pos.x, p.pos.z);
    return p;
  }
  function doors(t) {
    if (M.doorT === t) return; M.doorT = t;
    if (CBZ.sfxAt) CBZ.sfxAt(t ? "door_open" : "door_close", M.T.car.pos.x, M.T.car.pos.z, { volume: 0.7 });
  }
  function doorTick(dt) {
    const T = M.T; if (!T || !T.ok() || M.doorA === M.doorT) return;
    M.doorA += clamp(M.doorT - M.doorA, -dt / 0.55, dt / 0.55);
    if (CBZ.emergencyKit.rearDoors) CBZ.emergencyKit.rearDoors(T.car, smooth(M.doorA));
  }

  /* ---- who, tonight ------------------------------------------------------------- */
  const BLUES = { legs: 0x24304a, torso: 0x24304a, collar: 0x24304a, arms: 0x24304a, shoes: 0x101216 };
  function start(A) {
    if (M.R) C.scrap(M.R.n);
    M.T = null; M.crew = []; M.state = "off"; M.I = null; M.R = null; M.doorT = M.doorA = 0;
    const S = CBZ.survCamp && CBZ.survCamp.bay ? CBZ.survCamp.bay("ambulance") : null; if (!S) return;
    const T = C.truck("ambulance", S.x, S.z, S.h); if (!T) return;
    M.T = T; T.S = S;
    M.p = null; M.told = false;
    M.crew = C.enlist(2, S, BLUES, (ch) => {
      if (CBZ.cityApplyClothes) CBZ.cityApplyClothes(ch, "ems");
      if (CBZ.headwear) CBZ.headwear.wear(ch, "ballcap", { owner: "outfit", color: 0x1b2438 });
      if (CBZ.wornKit) CBZ.wornKit.wear(ch, "medbag");
    }, "medic");
    const cot = T.car.group.getObjectByName("emg_cot"); if (cot) cot.visible = false;     // (ours is the one she carries)
    const n = trolleyMesh(); A.root.add(n);
    M.R = { n, st: "in", k: 1, dir: 0, inYaw: 0, who: null, end: -1, x: S.x, y: 1.5, z: S.z, yaw: S.h, low: 0, leg: 0.68, pat: null };
    set("base"); M.wait = 6;
  }
  function set(s) { M.state = s; M.t = 0; M.k = 0; M.kt = 0; }
  function pick() {
    const L = AID() ? AID().list : []; let best = null, bs = 1e9;
    const x = M.T.ok() ? M.T.car.pos.x : M.crew[0].pos.x, z = M.T.ok() ? M.T.car.pos.z : M.crew[0].pos.z;
    for (const I of L) {
      if (I.done || I.light || I.state !== "down" || I.job || (I.skip || 0) > AID().now()) continue;
      const a = I.b.life && I.b.life.act; if (a && (a.k === "carried" || a.k === "dragged" || a.k === "crawl")) continue;      // (somebody has him, or he is on the move)
      if (C.danger(I.b.pos.x, I.b.pos.z) > 0.2) continue;
      const d = C.dist(I.b, x, z); if (!M.T.ok() && d > 45) continue;
      const s = I.left + d * 0.6 + (I.kind === "leg" ? 60 : 0);                 // who has least time, then who is nearest
      if (s < bs) { bs = s; best = I; }
    }
    return best;
  }
  function giveUp(I) { if (I) { I.skip = AID().now() + 20; I.keep = false; } M.I = null; }

  /* ---- it is on top of them --------------------------------------------------------- */
  function scatter() {
    const R = M.R;
    for (const b of M.crew) if (!b.dead) C.free(b);
    M.told = false; if (M.p) { C.free(M.p); M.p = null; }
    if (R) { R.who = null; R.held = false; R.wantLow = 0; R.slideCb = null; if (R.st === "slide") { if (R.k > 0.5) { R.st = "in"; R.k = 1; } else { R.st = "road"; R.y = null; } } const p = tipOff(R); if (p) C.free(p); }
    if (M.T) { M.T.siren = M.T.lights = false; M.T.halt(); }
    giveUp(M.I); set("scattered");
  }

  /* ---- the work ------------------------------------------------------------------------ */
  function tick(dt) {
    const T = M.T, R = M.R; if (!T || M.state === "off") return;
    M.t += dt; doorTick(dt);
    const L = M.crew.filter((b) => !b.dead && CBZ.bots.indexOf(b) >= 0), A = L[0], B = L[1] || L[0];
    if (!A) { T.siren = T.lights = false; T.halt(); if (R) { R.who = null; tipOff(R); } M.state = "off"; return; }
    if (M.state !== "scattered") {
      for (const b of L) if (C.danger(b.pos.x, b.pos.z) > 0.6 || (!b._ride && !C.up(b)) || b._inj || b._svc !== "medic") return scatter();
    }
    const I = M.I, lost = !T.ok();
    switch (M.state) {
      case "scattered":
        if (M.t < 4 || C.shut()) return;
        for (const b of L) if (C.danger(b.pos.x, b.pos.z) > 0.1 || !C.up(b) || b._inj || b.swim || (b._svc && b._svc !== "medic")) return;
        for (const b of L) C.claim(b, "medic");
        set("return"); return;
      case "return":                                              // to her, with whatever was left lying about
        if (lost) { for (const b of L) C.stop(b); set("foot"); return; }
        if (R.st !== "in") {
          if (M.t > 55 && R.st === "road") { R.who = null; C.stop(B); M.wait = 4; set("base"); return; }
          if (A !== B) stand(A, 0, false);
          rollHome(B); return;
        }
        doors(0);
        if (Math.hypot(T.car.pos.x - T.S.x, T.car.pos.z - T.S.z) > 14) { set("ferry"); return; }
        { const a = stand(A, 0, true), b = A === B || stand(B, 1, true); if ((a && b) || M.t > 30) { M.wait = 2; set("base"); } }
        return;
      case "ferry":                                               // she is a street away from her place: drive her back
        if (M.k === 0) { if (C.board(T, L)) { M.k = 1; if (!T.goTo(T.S.x, T.S.z, () => { M.k = 2; })) M.k = 2; } else if (M.t > 25) set("base"); return; }
        if (M.k === 2 || M.t > 60) { M.k = 2; if (C.alight(T, L)) { M.wait = 2; set("base"); } }
        return;
      case "foot": {                                              // no ambulance any more: the bag, and their legs
        if (R.who) R.who = null;
        if (C.shut()) return;
        if (!M.I) { M.wait -= dt; if (M.wait > 0) return; M.wait = 1; M.I = pick(); if (M.I) { M.k = 0; M.t = 0; } return; }
        if (I.b.dead || I.done || M.t > 50) { M.I = null; C.let(A); C.stop(A); return; }
        if (!I.job) { AID().woundAt(I, _p); if (C.go(A, _p.x, _p.z, { speed: 4 }) < 1.8) { C.stop(A); C.hold(A); if (!AID().treat(A, I.b, { kit: true })) { C.let(A); if (++M.k > 3) giveUp(I); } } }
        return;
      }
      case "base": {
        T.siren = T.lights = false;
        if (lost) { set("foot"); return; }
        stand(A, 0, false); if (A !== B) stand(B, 1, false);
        M.wait -= dt; if (M.wait > 0 || C.shut()) return;
        M.wait = 0.8;
        const c = pick(); if (!c) return;
        M.I = c;
        const d = C.dist(c.b, T.car.pos.x, T.car.pos.z);
        C.say(A, d > 26 ? "Got one. Let's go!" : "Over there!", 1.8);
        set(d > 26 ? "board" : "out"); return;
      }
      case "board":
        if (lost) { set("foot"); return; }
        if (C.board(T, L)) {
          const k = C.kerb(I.b.pos.x, I.b.pos.z, {}); T.siren = T.lights = true;
          if (k && T.goTo(k.x, k.z, () => { if (M.state === "roll") set("stop"); })) set("roll"); else { T.siren = T.lights = false; set("stop"); }
        } else if (M.t > 16) set("stop");
        return;
      case "roll":
        if (lost || !I || I.b.dead || (I.done && !I.b._inj) || M.t > 45) { T.halt(); set("stop"); }
        return;
      case "stop":
        T.siren = false;
        if (C.alight(T, L)) set(I && !I.done && !I.b.dead && I.state === "down" ? "out" : "return");
        return;
      case "out":
        if (!I || I.b.dead || I.b._inj !== I) { M.I = null; set("return"); return; }
        { const a = I.b.life && I.b.life.act; if (a && (a.k === "carried" || a.k === "dragged")) { M.I = null; C.say(A, "That's it. Bring them to the camp!", 2); set("return"); return; } }
        if (!I.job && !I.done) {
          AID().woundAt(I, _p);
          if (C.go(A, _p.x, _p.z, { speed: 4.3 }) < 1.8) {
            C.stop(A); C.hold(A);
            if (!AID().treat(A, I.b, { kit: true })) { C.let(A); if (++M.k > 3) { giveUp(I); set("return"); return; } }
            // the broken, the drowned and the cut go back lying down; the cold can walk
            else if (A !== B && !lost && I.kind !== "cold") I.keep = true;
          }
        }
        if (A !== B && !lost) fetch(B, I.b);
        if (I.done) { if (I.keep) set("trolley"); else { M.I = null; set("return"); } return; }
        if (M.t > 70) { giveUp(I); set("return"); }
        return;
      case "trolley": loadUp(dt, A, B, I); return;
      case "back":
        if (lost || !R.pat) { const p = tipOff(R); if (p) C.free(p); R.who = null; M.I = null; set("return"); return; }
        // one pushes, the other walks at his shoulder, and goes ahead for the doors
        T.at(-1.5, -4.6, _t);
        if (A !== B && Math.hypot(R.x - _t.x, R.z - _t.z) < 11) { if (C.go(A, _t.x, _t.z, { speed: 3, face: T.yaw() + 0.9 }) < 0.7) doors(1); }
        else if (A !== B && R.st === "road") C.go(A, R.x + Math.cos(R.yaw) * 0.85 + Math.sin(R.yaw) * 0.5, R.z - Math.sin(R.yaw) * 0.85 + Math.cos(R.yaw) * 0.5, { speed: 1.9, face: R.yaw - Math.PI / 2 });
        if (!rollHome(B)) { doors(0); set("loaded"); } else if (M.t > 80) scatter();
        return;
      case "loaded":
        if (lost) { set("back"); return; }
        if (Math.hypot(T.car.pos.x - T.S.x, T.car.pos.z - T.S.z) < 12) { set("unload"); return; }
        if (C.board(T, L)) { T.lights = true; if (T.goTo(T.S.x, T.S.z, () => { if (M.state === "bring") set("unload"); })) set("bring"); else set("unload"); }
        else if (M.t > 22) set("unload");
        return;
      case "bring": if (lost || M.t > 50) { T.halt(); set("unload"); } return;
      case "unload": unload(dt, A, B, L); return;
    }
  }
  /* he is patched up and sitting there; the trolley comes down beside him, one
     has him under the arm, he sits on the edge of it and lies back */
  function loadUp(dt, A, B, I) {
    const R = M.R, p = I ? I.b : M.p;
    if (!p || p.dead) { M.I = null; R.wantLow = 0; R.held = false; set("return"); return; }
    if (!M.k) {
      if (M.t > 28 || I.b._inj !== I) { giveUp(I); set("return"); return; }
      if (!fetch(B, p)) return;
      M.k = 1; M.kt = M.t; R.held = true; R.wantLow = 1; C.stop(B); C.hold(B);
      return;
    }
    C.pose(B, dt, 0);
    if (M.k === 1) {                                              // it goes down on its legs, and he is helped up
      if (R.low < 0.95) return;
      if (!M.told) { M.told = true; C.say(A, "Up you get. Easy.", 2); I.keep = false; M.kt = M.t; AID().close(I); if (I.lying) { if (p._phys) p._phys.down = 0.05; } else CBZ.survLife.stop(p); M.p = p; }
      // (he gets his good leg under him first)
      if (M.t - M.kt < 0.7 || !C.up(p) || p.life && p.life.act) { if (M.t - M.kt > 6) fail(p, B, A); return; }
      if (!C.claim(p, "patient")) { fail(p, B, A); return; }
      M.told = false; C.stop(p); C.hold(p); p._bedfast = true;
      const q = Object.assign({}, bedOf(R));
      if (MV().lie(p, q, { onDone() { M.k = 3; }, onAbort() { M.k = 4; } })) { M.k = 2; M.kt = M.t; } else M.k = 4;
      return;
    }
    // the hand that steadies him
    if (M.k === 2 || M.k === 3) { if (C.dist(A, p.pos.x, p.pos.z) > 0.95 && !C.held(A)) C.go(A, p.pos.x + Math.cos(R.yaw) * 0.2, p.pos.z - Math.sin(R.yaw) * 0.2, { speed: 1.6 }); }
    if (M.k === 2) { if (MV().busy && !MV().busy(p)) C.pose(p, dt, 0); if (M.t - M.kt > 10) M.k = 4; return; }
    if (M.k === 3) {
      MV().stand(p, { instant: true }); R.pat = p; R.wantLow = 0; R.held = false; M.p = null; M.I = null;
      C.let(B); C.let(A); takeBar(R, B, R.end); set("back"); return;
    }
    fail(p, B, A);
  }
  function fail(p, B, A) {
    M.told = false; M.R.held = false; M.R.wantLow = 0; M.p = null; M.I = null;
    C.free(p); C.let(B); C.let(A); if (CBZ.survCamp) CBZ.survCamp.send(p, 1); set("return");
  }
  // at the lawn: out with him, along to a cot, and he gets on to it himself
  function unload(dt, A, B, L) {
    const T = M.T, R = M.R, p = R.pat || M.p;
    T.siren = T.lights = false;
    if (!C.alight(T, L) || !p) { if (!p && !L.some((b) => b._ride)) { M.p = null; set("return"); } return; }
    if (M.k === 0) { if (R.st === "road" && R.who === B) { M.k = 1; M.kt = M.t; } else if (M.t > 40) return done(p, B); else fetch(B, null); return; }
    if (M.k === 1) {
      // up off the pavement to the end of the awning
      const q = CBZ.survCamp.at(), x = q ? q.drop[0] : R.x, z = q ? q.drop[1] : R.z;
      if (A !== B) C.go(A, R.x + Math.cos(R.yaw) * 0.9, R.z - Math.sin(R.yaw) * 0.9, { speed: 2 });
      if (Math.hypot(R.x - x, R.z - z) > 1.0 && M.t - M.kt < 22) { C.go(B, x, z, { speed: 1.9 }); return; }
      C.stop(B); C.hold(B); R.held = true; R.wantLow = 1; M.k = 2; M.kt = M.t; return;
    }
    C.pose(B, dt, 0);
    if (M.k === 2) {
      if (R.low < 0.95 && M.t - M.kt < 3) return;
      // sat up on the side of it with his feet down
      const cot = CBZ.survCamp.cot(p), s = cot && (cot.x - R.x) * Math.cos(R.yaw) - (cot.z - R.z) * Math.sin(R.yaw) < 0 ? -1 : 1, f = R.yaw + s * Math.PI / 2;
      R.pat = null; M.p = p; p.char.lying = null; p.group.rotation.set(0, f, 0); p._bedfast = false;
      p.pos.set(R.x + Math.cos(R.yaw) * s * 0.7, C.ground(R.x, R.z), R.z - Math.sin(R.yaw) * s * 0.7);
      if (MV().sit(p, { x: R.x + Math.cos(R.yaw) * s * 0.10, y: C.ground(R.x, R.z), z: R.z - Math.sin(R.yaw) * s * 0.10, face: f, cushion: LOW + 0.12 }, { instant: true })) { M.k = 3; M.kt = M.t; } else done(p, B);
      return;
    }
    if (M.k === 3) { C.pose(p, dt, 0); if (M.t - M.kt > 1.5) { M.k = 4; M.kt = M.t; MV().stand(p); C.say(p, "I've got it. Thank you.", 2.2); } return; }
    if (M.k === 4 && (M.t - M.kt > 3 || (M.t - M.kt > 0.9 && !MV().busy(p)))) done(p, B);
  }
  function done(p, B) {
    const R = M.R; R.pat = null; R.held = false; R.wantLow = 0; M.p = null; M.I = null;
    p.char.lying = null; if (Math.abs(p.group.rotation.z) > 0.1) { p.group.rotation.z = 0; p.pos.y = C.ground(p.pos.x, p.pos.z); }
    C.free(p); CBZ.survCamp.rest(p); C.let(B); set("return");
  }

  /* ---- about the ambulance: one at the tail, one by the cab ---------------------------- */
  function stand(b, i, quick) {
    const T = M.T;
    if (b._ride) { if (!C.climbing(b)) C.climb(b, T, b._seat, true); return false; }
    if (C.held(b)) return false;
    const s = T.S.side || -1; T.at(s * (i ? 1.75 : 1.9), i ? 1.6 : -2.6, _t);
    const d = C.dist(b, _t.x, _t.z);
    if (d > 0.7) C.go(b, _t.x, _t.z, { speed: quick ? 3.2 : 1.7, face: T.yaw() + s * 1.3 });
    return d < 1.3;
  }
  /* THE TROLLEY OUT. To the tail, the doors, his hands on the near bar, back
     with it at a walk; round to the far end of it, and to `p` if there is one.
     True when it stands beside him with B at its bar. */
  function fetch(b, p) {
    const T = M.T, R = M.R;
    if (R.st === "slide") return false;
    if (R.st === "in") {
      const e = R.inYaw === 0 ? -1 : 1;
      // (the bar he takes is the one at the doors)
      const c = T.car.pos, y = T.yaw(), sd = (b.pos.x - c.x) * Math.cos(y) - (b.pos.z - c.z) * Math.sin(y) < 0 ? -1 : 1;
      T.at(IN.x, -4.5, _t); const x = _t.x, z = _t.z; T.at(1.6 * sd, -5.0, _t);                 // clear of the leaves as they swing
      if (M.doorA >= 0.85 || C.walk(b, "tail", [[_t.x, _t.z], [x, z]], { speed: 3.4, face: y })) {
        doors(1);
        if (M.doorA < 0.85) return false;
        T.at(IN.x, IN.z - (BAR + ARM) - 0.1, _t);
        if (!C.walk(b, "bar-in", [[x, z], [_t.x, _t.z]], { speed: 1.8, face: y })) return false;
        C.stop(b); b._walk = null; C.hold(b); takeBar(R, b, e);
        R.st = "slide"; R.dir = -1; R.k = 1;
        R.slideCb = () => { C.let(b); R.who = null; R.swap = -e; };
      }
      return false;
    }
    if (R.who !== b) {
      // the end he needs: the one toward her if it has just come out, else the nearer
      let e = R.swap || 0;
      if (!e) { const a = barSpot(R, -1, _t), da = Math.hypot(b.pos.x - a.x, b.pos.z - a.z), c = barSpot(R, 1, _t); e = da < Math.hypot(b.pos.x - c.x, b.pos.z - c.z) ? -1 : 1; }
      if (C.walk(b, "bar" + e, round(R, b, e), { speed: 3, face: pushYaw(R, e) }) && Math.abs(MV().wrap(b.group.rotation.y - pushYaw(R, e))) < 0.3) { b._walk = null; R.swap = 0; takeBar(R, b, e); }
      return false;
    }
    if (!p) return true;
    // alongside him, head to head or head to foot, a pace off
    C.lieDir(p, _d);
    // (on the other side of him from whoever is kneeling there)
    const sx = _d.z, sz = -_d.x, w = p._inj && p._inj.sd, side = w ? -w : (b.pos.x - p.pos.x) * sx + (b.pos.z - p.pos.z) * sz > 0 ? 1 : -1;
    const along = (b.pos.x - p.pos.x) * _d.x + (b.pos.z - p.pos.z) * _d.z > 0 ? 1 : -1;
    const x = p.pos.x + sx * side * 1.05 + _d.x * along * (BAR + ARM), z = p.pos.z + sz * side * 1.05 + _d.z * along * (BAR + ARM);
    const f = Math.atan2(-_d.x * along, -_d.z * along), d = C.go(b, x, z, { speed: 2.8, face: f });
    return d < 0.7 && Math.abs(MV().wrap(b.group.rotation.y - f)) < 0.35;
  }
  // round the side of it, never through it
  const pts = [[0, 0], [0, 0], [0, 0]];
  function round(R, b, e) {
    const s = Math.sin(R.yaw), c = Math.cos(R.yaw), dx = b.pos.x - R.x, dz = b.pos.z - R.z;
    if (b._walk && b._walk.key === "bar" + e) return pts;
    const lz = dx * s + dz * c, side = dx * c - dz * s < 0 ? -1 : 1, B = barSpot(R, e, _t);
    const p = (i, lx, l) => { pts[i][0] = R.x + c * lx + s * l; pts[i][1] = R.z - s * lx + c * l; };
    if (lz * e > 0.4) { p(0, side * 0.2, e * (BAR + ARM + 0.3)); p(1, side * 0.1, e * (BAR + ARM + 0.1)); }
    else { p(0, side * 1.05, -e * 0.9); p(1, side * 1.05, e * 1.35); }
    pts[2][0] = B.x; pts[2][1] = B.z;
    return pts;
  }
  /* AND HOME WITH IT. Behind her, square on, and up over the sill. True while
     there is still something to do. */
  function rollHome(b) {
    const T = M.T, R = M.R;
    if (R.st === "in") return false;
    if (R.st === "slide") return true;
    if (R.who !== b) { if (!C.held(b)) fetch(b, null); return true; }
    T.at(IN.x, -3.6, _t); if (C.dist(b, _t.x, _t.z) < 6.5) doors(1);
    // a point well behind her first, so that it comes up the middle
    const back = OUTZ - (BAR + ARM);
    T.at(IN.x, back - 4.2, _t); const ax = _t.x, az = _t.z; T.at(IN.x, back, _t);
    const f = T.yaw(), sp = { speed: 2.1, face: f };
    if (!b._walk || b._walk.key !== "home") { const near = C.dist(b, _t.x, _t.z) < 2.2 && Math.abs(MV().wrap(b.group.rotation.y - f)) < 0.6; if (near) b._walk = { key: "home", i: 1 }; }
    if (!C.walk(b, "home", [[ax, az], [_t.x, _t.z]], sp)) return true;
    if (Math.abs(MV().wrap(b.group.rotation.y - f)) > 0.3) return true;
    b._walk = null; C.stop(b); C.hold(b);
    R.inYaw = R.end < 0 ? 0 : Math.PI; R.st = "slide"; R.dir = 1; R.k = 0; R.low = R.wantLow = 0;
    R.slideCb = () => { R.who = null; C.let(b); };
    return true;
  }

  /* ---- the hands on it -------------------------------------------------------------------- */
  C.late(function () {
    const R = M.R; if (!R) return;
    const b = R.who;
    if (b && b.char && !b.dead && (!CBZ.rigEyePx || CBZ.rigEyePx(b.char) > 7)) {
      R.n.updateMatrixWorld(true);
      const lean = R.st === "slide" ? 0.30 : R.held ? 0.38 * smooth(R.low) : 0.13;
      b.char.body.rotation.x = Math.max(b.char.body.rotation.x, lean); b.char.group.updateMatrixWorld(true);
      for (let s = -1; s <= 1; s += 2) {
        _s.set(s * 0.19, 0.075, R.end * BAR).applyMatrix4(R.n.matrixWorld);
        C.reach(b.char, _s, (s < 0) === (R.end < 0) ? "r" : "l", 1);                // his right is the trolley's -x when he is behind its foot
      }
      if (b.char.setHandPose) { b.char.setHandPose("l", "grip"); b.char.setHandPose("r", "grip"); }
    }
    // a hand on the shoulder of whoever is being got on to it, or walked beside
    const A = M.crew[0], q = R.pat || (M.k === 2 && M.state === "trolley" ? M.p : null);
    if (A && q && A !== b && !A.dead && A.char && !A._ride && q.char && C.dist(A, q.pos.x, q.pos.z) < 1.25) { C.point(q, "upperArmL", _p); const e = C.dist(A, _p.x, _p.z); if (e < 0.95) { _p.y += 0.05; C.reach(A.char, _p, "r", 1); } }
  });

  C.onMatch(start);
  CBZ.onUpdate(24.3, function (dt) { if (!C.on() || !M.R) return; tick(dt); trolleyTick(dt); });
})();
