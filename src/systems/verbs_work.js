/* CBZ.verbs.work: A BODY AT A JOB.

   A take (verbs_pickup.js) is one hand, once. This is what a body does with
   both hands for longer than a second: kneel at a dial, haul on a handwheel,
   scoop money off a shelf into a bag. A job owns the stance and both hands;
   what the hands do is the caller's tick, every frame.

     CBZ.verbs.work(actor, spec) -> J | null
       spec.key           the job's name
       spec.at            {x, z, yaw}: where he stands and which way he faces
                          (J.at may be moved while the job runs)
       spec.tick(J, dt)   sets J.body, J.l, J.r; returns true when it is done.
                          Runs whether or not anybody sees him.
       spec.end(J, cut)   once, however it ends; cut = why it was broken off
                          ("moved" | "gun" | "hurt" | "down" | "far" | "stopped") or null
       spec.keep          true: his feet may take him away (carrying as he goes)
       spec.broken(J)     a reason of the caller's own to stop, or null
     J.body   {kneel 0..1, both (on both knees, nothing of him ahead of them), drop m, stride rad (how far his feet are apart, one ahead), lean rad, leanMax rad, twist rad | null, roll rad, look Vector3 | null}
              lean is the least he bends; he bends further if a hand does not reach
              (arms: how much of his reach he is content to use, 0.86;
              own: the trunk and the legs stay his animation's, the hands are the job's)
     J.l, J.r a hand: .to(x, y, z, bx, by, bz, fx, fy, fz, pose), the back of the
              hand facing b and the fingers pointing along f (world); .knee(); .off()
     J.near   nobody has to be shown him when this is false
     J.focus  Vector3: what he is working on, for the player's lens. In first
              person his eyes go there; in third the boom comes in, looks down,
              and swings to the side with the most room. One touch of the mouse
              and the aim is the player's again. spec.lens {pitch, boom, up, x, z}:
              another framing than looking down on a bench; x, z a side to prefer.
     J.stop(why)

     CBZ.verbs.workOf(actor) -> J | null

   The player breaks off by walking away, drawing a gun, being hurt or going
   down; anybody else by being hurt, going down, or being told to do something
   else. The pose is a late layer (91.45, ahead of takes and touches), and first
   person reads the same two hands through CBZ.verbs.touchPlants. */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {}, THREE = window.THREE;
  const V = CBZ.verbs = CBZ.verbs || {};
  if (!THREE || V.work) return;

  const jobs = [];
  const TAU = Math.PI * 2;
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const smooth = function (v) { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  const lerp = function (a, b, t) { return a + (b - a) * t; };
  const turn = function (a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; };
  const _v = new THREE.Vector3(), _w = new THREE.Vector3();

  const GLIDE = 1.5, GLIDE_PLAYER = 1.7;      // m/s to his place
  const NEAR2 = 55 * 55;                      // past this he is arithmetic
  const IN = 0.24, OUT = 0.22;                // s for the stance to come on and go

  function isPlayer(a) { return !a || a === CBZ.player || a.isPlayer === true || (V.isPlayer && V.isPlayer(a)); }
  function bodyOf(a) {
    if (!V.body) return null;
    const pl = isPlayer(a), B = V.body(pl && V.playerActor ? V.playerActor() : a);
    if (B && pl) { B.ch = CBZ.playerChar || B.ch; if (CBZ.player) B.pos = CBZ.player.pos; }
    return B;
  }
  function armedPlayer() { return !!(CBZ.playerArmed && CBZ.playerArmed()); }

  /* ---- a hand ---- */
  function Hand(J, side) {
    this.J = J; this.side = side; this.on = false; this.w = 0; this.posed = false;
    this.p = new THREE.Vector3(); this.n = new THREE.Vector3(0, 1, 0); this.f = new THREE.Vector3(0, 0, 1);
    this.q = new THREE.Vector3(); this.qn = new THREE.Vector3(0, 1, 0); this.qf = new THREE.Vector3(0, 0, 1);
    this.pose = "open"; this.rate = 24; this.fresh = true; this.own = false;
    this.rec = { p: this.q, arm: side, w: 0, bk: this.qn, fg: this.qf, pose: "open" };
  }
  Hand.prototype.to = function (x, y, z, bx, by, bz, fx, fy, fz, pose) {
    this.p.set(x, y, z);
    if (bx || by || bz) this.n.set(bx, by, bz).normalize();
    if (fx || fy || fz) this.f.set(fx, fy, fz).normalize();
    if (pose) this.pose = pose;
    this.on = true; this.own = false;
    return this;
  };
  // the free hand braced on his own thigh
  Hand.prototype.knee = function () { this.on = true; this.own = true; this.pose = "relaxed"; return this; };
  Hand.prototype.off = function () { this.on = false; return this; };
  Hand.prototype.step = function (dt) {
    const J = this.J, ch = J.B.ch;
    if (this.own && ch && ch.parts && ch.parts.ll && ch.parts.rl) {
      // the leg on this side of him, whatever the rig calls it: its knee if that is up, else the middle of the thigh
      const y = ch.group.rotation.y, s = Math.sin(y), c = Math.cos(y);
      ch.parts.ll.getWorldPosition(_v); ch.parts.rl.getWorldPosition(_w);
      const leg = ((_v.x - _w.x) * c - (_v.z - _w.z) * s > 0) === (this.side === "l") ? ch.parts.ll : ch.parts.rl, low = leg.userData && leg.userData.low;
      if (low) {
        low.getWorldPosition(this.p);
        const up = this.p.y - (J.B.pos.y || 0) > 0.26; if (!up) { leg.getWorldPosition(_v); this.p.lerp(_v, 0.45); }
        this.p.x += s * (up ? 0.02 : 0.06); this.p.z += c * (up ? 0.02 : 0.06); this.p.y += up ? 0.062 : 0.02;
        this.n.set(s * (up ? 0.35 : 1), up ? 1 : 0.35, c * (up ? 0.35 : 1)).normalize();
        this.f.set(s, up ? -0.45 : -1, c).normalize();
      }
    }
    if (this.on && this.w <= 0.001) { this.q.copy(this.p); this.qn.copy(this.n); this.qf.copy(this.f); }
    const k = 1 - Math.exp(-this.rate * dt);
    this.q.lerp(this.p, k); this.qn.lerp(this.n, k).normalize(); this.qf.lerp(this.f, k).normalize();
    this.w = clamp(this.w + (this.on && !J.leaving ? dt / 0.17 : -dt / 0.2), 0, 1);
    this.rec.w = smooth(this.w); this.rec.pose = this.pose;
  };

  // from his hip up to his shoulder's joint, as this body is built
  function trunk(B) { const a = B.ch && B.ch.parts && B.ch.parts.ra; return a && B.scale ? Math.max(0.2, a.position.y * B.scale - (B.hipY || 0.889)) : 0.5; }

  /* ---- the reach: how far he bends so that both hands get there ---- */
  function leanFor(J, B, drop, sink) {
    const b = J.body, lo = b.lean || 0, hi = b.leanMax != null ? b.leanMax : 1.15;
    const ch = B.ch, CA = CBZ.charArmTo;
    if (!ch || !CA || !CA.palmSpan) return lo;
    const Lt = trunk(B), hipY = (B.hipY || 0.889) - drop + sink, k = B.scale || 0.7;
    const yaw = ch.group.rotation.y, sy = Math.sin(yaw), cy = Math.cos(yaw), st = Math.sin(J.c.twist), ct = Math.cos(J.c.twist), px = B.pos.x, py = B.pos.y || 0, pz = B.pos.z;
    const R = CA.palmSpan(ch, "r") * (b.arms || 0.86);
    let best = lo, worst = 1e9;
    for (let th = lo; th <= hi + 1e-6; th += 0.08) {
      const s = Math.sin(th), c = Math.cos(th);
      let m = -1e9;
      for (let i = 0; i < 2; i++) {
        const h = i ? J.r : J.l;
        if (!h.on || h.own) continue;
        // this shoulder: turned about his spine, then bent over with it
        const dx = h.p.x - px, dz = h.p.z - pz, sx = ch.parts[i ? "ra" : "la"].position.x * k, z = -sx * st;
        m = Math.max(m, Math.hypot(dx * cy - dz * sy - sx * ct, h.p.y - py - hipY - (Lt * c - z * s), dx * sy + dz * cy - (Lt * s + z * c)) - R);
      }
      if (m < worst - 1e-4) { worst = m; best = th; }
      if (m <= 0) return th;
    }
    return best;
  }

  const S = function () { return { x: 0, v: 0 }; };
  function spring(s, to, w, dt) {                         // critically damped
    const a = -2 * w * s.v - w * w * (s.x - to);
    s.v += a * dt; s.x += s.v * dt;
    return s.x;
  }

  /* ---- write the body ---- */
  function pose(J, again) {
    const B = J.B, ch = B.ch, c = J.c, w = smooth(J.w);
    if (!ch || !ch.parts || !ch.body || !ch.group) return;
    const CA = CBZ.charArmTo, low = ch.low || {};
    if (!again) {
      ch.kneelB = c.kneel > 0.002 ? smooth(c.kneel) : 0;        // animChar puts the legs and the hips there
      ch.kneelBoth = ch.kneelB > 0 ? smooth(c.both) : 0;
      J.knelt = ch.kneelB > 0;
      const drop = c.drop.x * w * (1 - c.kneel);
      if (J.body.own) { c.lean.x = ch.body.rotation.x; c.lean.v = 0; }        // (where the job's stance would take over from)
      else {
      if (!J.knelt && (drop > 0.002 || J.sunk)) {
        const a = w, st = (J.body.stride || 0.12) * Math.min(1, drop / 0.12);
        for (let i = 0; i < 2; i++) {
          const leg = i ? ch.parts.rl : ch.parts.ll, kn = i ? low.rl : low.ll;
          if (!leg) continue;
          const fwd = i ? st : -st * 0.8, lk = legSolve(ch, Math.max(0, drop), fwd);         // one foot ahead of the other
          leg.rotation.x = lerp(leg.rotation.x, -lk[0] - fwd, a);
          leg.rotation.z = lerp(leg.rotation.z, i ? -0.07 : 0.07, a * 0.7);
          if (kn) kn.rotation.x = lerp(kn.rotation.x, lk[1], a);
          const foot = leg.userData && leg.userData.foot;
          if (foot) { const fl = foot.userData.flex || [-0.35, 0.7]; foot.rotation.x = lerp(foot.rotation.x, clamp(-(leg.rotation.x + (kn ? kn.rotation.x : 0)), fl[0], fl[1]), a); }
        }
        if (ch.model) ch.model.position.y = drop > 0.002 ? -drop : 0;
        J.sunk = drop > 0.002;
      }
      ch.body.rotation.x = lerp(ch.body.rotation.x, c.lean.x, w);
      ch.body.rotation.y = lerp(ch.body.rotation.y, c.tw.x, w);
      ch.body.rotation.z = lerp(ch.body.rotation.z, c.roll.x, w);
      if (ch.neck) {
        ch.neck.rotation.x = lerp(ch.neck.rotation.x, c.nx.x, w);
        ch.neck.rotation.y = lerp(ch.neck.rotation.y, c.ny.x, w);
      }
      if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
      }
    }
    if (!CA || !CA.plant) return;
    ch.group.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      const h = i ? J.r : J.l, hw = h.rec.w;
      if (hw > 0.01) { h.miss = CA.plant(ch, h.q, h.side, h.qn, h.qf, hw, h.pose); h.posed = true; }
      else if (h.posed) { h.posed = false; h.miss = null; CA.contactRelease(ch, h.side, "relaxed"); }
    }
  }
  function legSolve(ch, dropW, fwd) {
    const P = ch.profile || {}, s = (ch.group.userData && ch.group.userData.humanScale) || 0.7;
    const U = P.legUp || 0.46, L = P.legLo || 0.49, hip = ch.hipY || (U + L);
    const D = clamp((hip - dropW / s) / Math.cos(fwd || 0), 0.35 * (U + L), U + L - 1e-4);
    _leg[0] = Math.acos(clamp((U * U + D * D - L * L) / (2 * U * D), -1, 1));
    _leg[1] = Math.PI - Math.acos(clamp((U * U + L * L - D * D) / (2 * U * L), -1, 1));
    return _leg;
  }
  const _leg = [0, 0], _kl = {};

  function stance(J, dt) {
    const B = J.B, ch = B.ch, b = J.body, c = J.c;
    c.kneel = clamp(c.kneel + (!J.leaving && b.kneel > 0.5 ? dt / 0.42 : -dt / 0.38), 0, 1);
    if (!J.leaving) c.both = c.kneel < 0.4 ? (b.both ? 1 : 0) : clamp(c.both + (b.both ? dt : -dt) / 0.36, 0, 1);
    spring(c.drop, J.leaving ? 0 : b.drop || 0, 12, dt);
    spring(c.roll, J.leaving ? 0 : b.roll || 0, 10, dt);
    if (!ch || !ch.group || !B.pos) return;
    let sink = 0;
    if (c.kneel > 0 && CBZ.moves && CBZ.moves.kneelLegs) sink = CBZ.moves.kneelLegs(ch, ch._kneelSol || (ch._kneelSol = {})).sink * smooth(c.kneel);
    c.sink = sink - c.drop.x * (1 - c.kneel);
    let tw = b.twist;
    if (tw == null) {
      let a = 0, n = 0;
      for (let i = 0; i < 2; i++) { const h = i ? J.r : J.l; if (h.on && !h.own) { a += clamp(turn(ch.group.rotation.y, Math.atan2(h.p.x - B.pos.x, h.p.z - B.pos.z)), -1.4, 1.4); n++; } }
      tw = n ? clamp(a / n * 0.55, -0.6, 0.6) : 0;
    }
    spring(c.tw, J.leaving ? 0 : tw, 11, dt); c.twist = c.tw.x;
    const ln = J.leaving ? 0.02 : leanFor(J, B, c.drop.x, sink);
    spring(c.lean, ln, J.quick || 13, dt);
    // the head
    let nx = 0.1, ny = 0;
    if (b.look && !J.leaving) {
      const dx = b.look.x - B.pos.x, dz = b.look.z - B.pos.z, yaw = ch.group.rotation.y + c.tw.x;
      const Lt = trunk(B) + 0.32, out = Lt * Math.sin(c.lean.x);
      const hy = (B.pos.y || 0) + (B.hipY || 0.889) + c.sink + Lt * Math.cos(c.lean.x);
      nx = clamp(Math.atan2(hy - b.look.y, Math.max(0.16, Math.hypot(dx, dz) - out)) - c.lean.x, -0.75, 0.6);
      ny = clamp(turn(yaw, Math.atan2(dx, dz)), -0.95, 0.95) * 0.85;
    }
    spring(c.nx, nx, 11, dt); spring(c.ny, ny, 11, dt);
  }

  /* ---- his place ---- */
  const _g = new THREE.Vector3();
  function glide(J, dt) {
    const at = J.at, B = J.B, p = B.pos, ch = B.ch;
    if (!at || !p) { J.there = true; return; }
    const dx = at.x - p.x, dz = at.z - p.z, d = Math.hypot(dx, dz);
    J.there = d < 0.05;
    // no nearer for a while: what is in his way (a wall, a counter's edge, his own girth) is there to stay
    if (at.x !== J.atx || at.z !== J.atz) { J.atx = at.x; J.atz = at.z; J.closest = d; J.stuck = 0; }
    else if (J.there || d < J.closest - 0.008) { J.closest = d; J.stuck = 0; }
    else if ((J.stuck += dt) > 0.3) { if (d < 0.45) J.there = true; else { finish(J, "far"); return; } }
    if (d > 0.004) {
      const v = Math.min(at.speed || (J.isP ? GLIDE_PLAYER : GLIDE), d * 7 + 0.15), k = Math.min(1, v * dt / d);
      _g.set(p.x + dx * k, p.y, p.z + dz * k);
      if (d > 0.12 && CBZ.collideSlide) {                    // what stands in the way stands in his way
        const y = p.y || 0;
        CBZ.collideSlide(_g, 0.24, y + 0.45, y + 1.5);
      }
      p.x = _g.x; p.z = _g.z;
      if (ch && ch.group && ch.group.position !== p) { ch.group.position.x = p.x; ch.group.position.z = p.z; }
      if (ch && v > 0.4) ch._verbWalk = CBZ.now || 0;
    }
    if (at.yaw != null && ch && ch.group) {
      const g = ch.group, da = turn(g.rotation.y, at.yaw);
      g.rotation.y += clamp(da * Math.min(1, dt * 9), -5 * dt, 5 * dt);
    }
  }

  function why(J) {
    const a = J.actor;
    if (J.spec.broken) { const w = J.spec.broken(J); if (w) return w; }
    if (J.isP) {
      const p = CBZ.player;
      if (!p || p.dead || p.ko > 0 || p.stun > 0 || p.driving || p.inCar || p.vehicle || p.swimming || p._cityArrested || (CBZ.playerChar && CBZ.playerChar.traversePose)) return "down";
      if (J.t > 0.3 && (armedPlayer() || (CBZ.isADS && CBZ.isADS()))) return "gun";
      if (J.t > 0.3 && !J.spec.keep && (p.speed || 0) > 0.8) return "moved";
      if (J.t > 0.3 && !p.grounded && p.grounded != null) return "moved";
      const hp = p.hp; if (hp < J.hp - 2) return "hurt"; J.hp = hp;
      return null;
    }
    if (!a || a.dead || a.ko > 0 || a.inCar || a.restraint || a._npcAttached || a._dormant || (CBZ.body && CBZ.body.floored(a))) return "down";
    const hp = a.hp; if (hp < J.hp - 2) return "hurt"; J.hp = hp;
    if (!J.spec.calm && (a.rage || a.state === "fight" || a.state === "flee")) return "stopped";
    return null;
  }

  function finish(J, cut) {
    if (J.done) return;
    J.done = true; J.leaving = true;
    if (!J.isP && J.hadCtl != null) J.actor.controlled = J.hadCtl;
    if (J.spec.end) { try { J.spec.end(J, cut || null); } catch (e) { console.error("[work " + J.key + "]", e); } }
  }

  V.work = function (actor, spec) {
    const pl = isPlayer(actor), B = bodyOf(actor);
    if (!spec || !B || !B.pos) return null;
    const old = V.workOf(actor);
    if (old) old.stop("stopped");
    const pk = V.pickupOf ? V.pickupOf(pl ? CBZ.player : actor) : null;
    if (pk && pk.cancel) pk.cancel();
    if (pl) {
      hookEye();
      if (CBZ.fpsSetAim) CBZ.fpsSetAim(false);
      if (CBZ.playerHolster && armedPlayer()) CBZ.playerHolster(true);
    }
    const J = {
      actor: pl ? CBZ.player : actor, isP: pl, B: B, spec: spec, key: spec.key || "work", t: 0, w: 0, done: false, leaving: false,
      at: spec.at || null, there: !spec.at, near: true, focus: spec.focus || null, side: null, lensOff: false, lensY: null, lensP: 0, lensF: false, hp: pl ? CBZ.player.hp : actor.hp, hadCtl: null, knelt: false, sunk: false, quick: 0, stuck: 0,
      body: { kneel: 0, both: 0, drop: 0, stride: 0, lean: 0.05, leanMax: 1.15, twist: null, roll: 0, look: null, own: false },
      c: { kneel: 0, both: 0, drop: S(), lean: S(), tw: S(), roll: S(), nx: S(), ny: S(), twist: 0, sink: 0 },
      l: null, r: null, stop: null, seed: 0,
    };
    J.l = new Hand(J, "l"); J.r = new Hand(J, "r");
    const ch = B.ch;
    if (ch && ch.body) { J.c.lean.x = ch.body.rotation.x; if (ch.kneelB > 0) { J.c.kneel = Math.min(1, ch.kneelB); J.c.both = +ch.kneelBoth || 0; } }
    // one thing after another: this begins with the body as the last one has it
    for (let i = jobs.length - 1; i >= 0; i--) {
      const O = jobs[i]; if (!O.done || !ch || O.B.ch !== ch) continue;
      J.c = O.c; J.w = O.w; J.knelt = O.knelt; J.sunk = O.sunk; J.lensOff = O.lensOff;
      for (const k of ["l", "r"]) { const a = J[k], b = O[k]; a.w = b.w; a.posed = b.posed; for (const v of ["p", "n", "f", "q", "qn", "qf"]) a[v].copy(b[v]); a.pose = b.pose; }
      jobs.splice(i, 1);
    }
    if (!pl) { J.hadCtl = !!actor.controlled; actor.controlled = true; actor.path = null; actor.moveOrder = null; actor.speed = 0; }
    J.stop = function (w) { finish(J, w || "stopped"); };
    push(ch, 0.08);
    jobs.push(J);
    return J;
  };
  V.workOf = function (actor) {
    const pl = isPlayer(actor);
    for (let i = 0; i < jobs.length; i++) { const J = jobs[i]; if (!J.done && (pl ? J.isP : J.actor === actor)) return J; }
    return null;
  };
  V.works = jobs;

  function near(J) {
    const B = J.B, ch = B.ch, cam = CBZ.camera;
    if (!ch || !ch.parts || !ch.group || ch.group.visible === false && !J.isP) return false;
    if (!cam || J.isP) return true;
    const dx = B.pos.x - cam.position.x, dz = B.pos.z - cam.position.z;
    return dx * dx + dz * dz < NEAR2;
  }
  let turnNo = 0;
  function update(dt) {
    if (!jobs.length && !(CBZ.cam && CBZ.cam.work > 0)) return;
    dt = Math.min(0.1, Math.max(0, dt || 0));
    boom(V.workOf(CBZ.player), dt);
    turnNo++;
    for (let i = jobs.length - 1; i >= 0; i--) {
      const J = jobs[i];
      if (J.turn === turnNo) continue;
      J.turn = turnNo;
      if (!J.isP && J.actor.char && J.B.ch !== J.actor.char) J.B = bodyOf(J.actor) || J.B;       // a rig handed back or lent anew
      J.near = near(J);
      if (!J.done) {
        J.t += dt;
        const w = why(J);
        if (w) finish(J, w);
        else {
          glide(J, dt);
          let over = J.done;
          if (!over) try { over = J.spec.tick(J, dt) === true; } catch (e) { console.error("[work " + J.key + "]", e); over = true; }
          if (over) finish(J, null);
        }
        if (jobs[i] !== J) { i = jobs.length; continue; }      // (what he went on to has his body now)
      }
      J.w = clamp(J.w + (J.leaving ? -dt / OUT : dt / IN), 0, 1);
      if (J.isP) lens(J, dt);
      if (J.near) { stance(J, dt); J.l.step(dt); J.r.step(dt); pose(J, false); }
      if (J.leaving && (!J.near || (J.w <= 0 && J.c.kneel <= 0 && J.l.w <= 0 && J.r.w <= 0))) { letGo(J); jobs.splice(i, 1); }
    }
  }
  // how far an arm may pull its shoulder out of the coat: the back does the rest
  function push(ch, m) { if (ch && ch.parts) for (const k of ["la", "ra"]) if (ch.parts[k]) ch.parts[k].userData.pushMax = m; }
  function letGo(J) {
    const ch = J.B.ch;
    if (!ch) return;
    // whoever has the body next (another job on the same man) keeps what it set
    for (let i = 0; i < jobs.length; i++) if (jobs[i] !== J && jobs[i].B.ch === ch) return;
    ch.kneelB = ch.kneelBoth = 0; push(ch, 0);
    if (J.sunk && ch.model) ch.model.position.y = 0;
    if (CBZ.charArmTo && CBZ.charArmTo.contactRelease) for (const h of [J.l, J.r]) if (h.posed) CBZ.charArmTo.contactRelease(ch, h.side, "relaxed");
  }
  function late() {
    for (let i = 0; i < jobs.length; i++) {
      const J = jobs[i], a = J.actor;
      if (!J.isP && J.near && (a.armed || a.gun || a.weapon)) pose(J, true);
    }
  }

  /* First person, and whoever asks which hand is busy. */
  const plants = V.touchPlants, busy = V.handBusy;
  V.touchPlants = function () {
    const out = plants ? plants() : [];
    for (let i = 0; i < jobs.length; i++) {
      const J = jobs[i];
      if (!J.isP) continue;
      if (J.l.rec.w > 0.01 && !J.l.own) out.push(J.l.rec);
      if (J.r.rec.w > 0.01 && !J.r.own) out.push(J.r.rec);
    }
    return out;
  };
  V.handBusy = function (actor, arm) {
    const J = actor && V.workOf(actor);
    if (J && !J.leaving) return "work";
    return busy ? busy(actor, arm) : null;
  };
  function eye(J) {                                        // his eyes, over the ground he stands on
    const Lt = 0.92;
    return (J.B.pos.y || 0) + (CBZ.playerEyeHeight ? CBZ.playerEyeHeight() : 1.65) + J.c.sink * smooth(J.w) - Lt * (1 - Math.cos(J.c.lean.x)) * 0.45 * smooth(J.w);
  }
  function hookEye() {
    const M = CBZ.moves;
    if (!M || M._workEye) return;
    const was = M.eyeY; M._workEye = true;
    M.eyeY = function (p) {
      const y = was ? was(p) : null;
      if (y != null) return y;
      for (let i = 0; i < jobs.length; i++) if (jobs[i].isP) return eye(jobs[i]);
      return null;
    };
  }

  // the player's lens goes to the work; one touch of the mouse and the aim is his again
  function lens(J, dt) {
    const cam = CBZ.cam, eye = CBZ.camera && CBZ.camera.position;
    if (!J.focus || J.lensOff || J.done || !cam || !eye) return;
    const fpv = !!(CBZ.fpsActive && CBZ.fpsActive()), fp = fpv && CBZ.fpsPitch ? CBZ.fpsPitch() : 0;
    if (J.lensY != null && J.lensF === fpv && (Math.abs(turn(J.lensY, cam.yaw)) > 2e-4 || Math.abs(fp - J.lensP) > 2e-4)) { J.lensOff = true; return; }
    if (fpv) {
      const dx = J.focus.x - eye.x, dy = J.focus.y - eye.y, dz = J.focus.z - eye.z, k = 1 - Math.exp(-(4 + 3 * J.w) * dt);
      cam.yaw += turn(cam.yaw, Math.atan2(-dx, -dz)) * k;
      if (CBZ.fpsPitch) CBZ.fpsPitch(fp + (Math.atan2(dy, Math.max(0.15, Math.hypot(dx, dz))) - fp) * k);
    } else {
      if (J.side == null) J.side = bestSide(J);
      cam.yaw += turn(cam.yaw, J.side) * (1 - Math.exp(-3.4 * dt));
    }
    J.lensY = cam.yaw; J.lensP = fpv && CBZ.fpsPitch ? CBZ.fpsPitch() : 0; J.lensF = fpv;
  }
  // from behind his shoulder or his side, wherever the boom fits, and as little of a turn as that takes
  function bestSide(J) {
    const L = J.spec.lens || {}, R = L.boom || 2.5, pt = L.pitch == null ? 0.52 : L.pitch;
    const at = J.at || J.B.pos, y = (J.B.pos.y || 0) + (L.up || 1.02), F = Math.atan2(J.focus.x - at.x, J.focus.z - at.z), now = CBZ.cam.yaw, c = Math.cos(pt) * R, up = Math.sin(pt) * R;
    let best = now, bs = -1e9;
    for (let i = -7; i <= 7; i++) {
      const off = i * 0.26, a = F + Math.PI + off, x = at.x + Math.sin(a) * c, z = at.z + Math.cos(a) * c;
      const free = CBZ.camClearDist ? Math.min(R, CBZ.camClearDist(at.x, y, at.z, x, y + up, z, 0.26)) : R;
      const s = (L.x || L.z ? 0.9 * (Math.sin(a) * (L.x || 0) + Math.cos(a) * (L.z || 0)) : 0) + free / R * 1.6 + 0.55 * Math.sin(Math.min(1, Math.abs(off) / 0.95) * Math.PI / 2) - 0.35 * Math.max(0, Math.abs(off) - 1.2) - 0.14 * Math.abs(turn(now, a));
      if (s > bs) { bs = s; best = a; }
    }
    return best;
  }
  // the boom's own ease, in and out (systems/camera.js reads cam.work)
  function boom(J, dt) {
    const cam = CBZ.cam; if (!cam) return;
    const to = J && !J.done && J.focus && !(CBZ.fpsActive && CBZ.fpsActive()) ? 1 : 0, w = cam.work || 0;
    if (to) { const L = J.spec.lens; cam.workPitch = L && L.pitch != null ? L.pitch : null; cam.workBoom = L && L.boom || 0; cam.workUp = L && L.up || 0; }
    if (w === to) return;
    cam.work = Math.abs(to - w) < 0.004 ? to : w + (to - w) * (1 - Math.exp(-(to ? 4.2 : 3.4) * dt));
  }

  V.workUpdate = update;
  if (typeof CBZ.onUpdate === "function") CBZ.onUpdate(91.45, update);
  if (typeof CBZ.onAlways === "function") CBZ.onAlways(54.72, late);
})();
