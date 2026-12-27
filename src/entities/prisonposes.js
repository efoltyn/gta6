/* ============================================================
   entities/prisonposes.js: WHAT A MAN'S BODY DOES WITH HIS DAY INSIDE.

   Nothing in the prison had a body for eating, lifting, throwing a ball,
   mopping or holding a tray. A man "busy" on the yard stood where he was and
   waved both arms in the air. This file is the bodies; systems/prisonlife.js
   and systems/prisonsport.js decide who does what, where and when.

   One layer, CBZ.verbPoses (entities/verbposes.js), does the writing: a pose
   here fills absolute joint targets and that layer damps them onto the rig,
   weights them in and lets them go. On top of it this file adds the three
   things a man on a piece of equipment needs and a standing hold does not:

     ROOT    where his hips are and how the whole body lies (B.root): flat on
             a bench, hung from a bar, planked on his hands. It is an offset of
             the model under his group, so his place in the world, his collider
             and everything that reads his position stay honest.
     HANDS   up to two contact points in the world, solved exactly with
             charArmTo.plant (B.hand): the bar, the tray, the ball, the tile.
     FEET    legs solved to points on the floor (B.foot), soles flat.

   CBZ.lifePose
     play(actor, name) -> B     his body is this pose from now on; B.p is the
                                pose's own numbers (k, t, ...), written by the
                                activity that is running him
     stop(actor)                he lets go, over a third of a second
     drop(actor)                this instant (dead, dropped, gone)
     on(actor)                  the pose's name or null
     hold(actor, side, out)     where that fist is closed, in the world
     POSES                      the rows
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  // the channel numbers of CBZ.verbPoses (its own order)
  const DROP = 0, B_RX = 1, B_RY = 2, B_RZ = 3, B_PY = 4, N_RX = 5, N_RY = 6, N_RZ = 7,
    LL_RX = 18, LL_RY = 19, LL_RZ = 20, LL_K = 21, RL_RX = 22, RL_RY = 23, RL_RZ = 24, RL_K = 25;
  const BODY = 1, ARML = 2, ARMR = 4, LEGS = 8, ALL = 15, UPPER = 7;
  const c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const sm = (v) => { v = c01(v); return v * v * (3 - 2 * v); };
  const seg = (k, a, b) => sm((k - a) / (b - a));
  const mix = (a, b, t) => a + (b - a) * t;
  const PI = Math.PI;

  function VP() { return CBZ.verbPoses; }
  function hsOf(ch) { return (ch.group && ch.group.userData && ch.group.userData.humanScale) || 0.7; }
  // world metres from the floor to his hip joints
  function hipH(ch) { return (ch.hipY || 1.27) * hsOf(ch); }
  function shoulderH(ch) { return ch.parts.la.position.y * hsOf(ch); }

  /* ---- ONE BODY'S RECORD --------------------------------------------------- */
  function hand() { return { on: false, w: 0, k: 1, pose: "grip", p: new THREE.Vector3(), n: new THREE.Vector3(0, 1, 0), a: new THREE.Vector3(0, 0, 1) }; }
  function rec(n) {
    let B = n._lp;
    if (B) return B;
    B = n._lp = {
      n: n, name: null, fn: null, p: {}, rate: 14, t: 0, live: false,
      root: { on: false, rx: 0, y: 0, z: 0, x: 0 },             // wanted: pitch, and the hips' place over his feet's spot (m)
      cur: { rx: 0, y: 0, z: 0, x: 0, w: 0 }, app: { x: 0, y: 0, z: 0, rx: 0 },
      hands: { l: hand(), r: hand() }, psi: [null, null], rootRate: 9,
    };
    return B;
  }
  const _v = new THREE.Vector3();
  // a point in his own frame (m, from the floor under him, +z ahead, +x his left)
  function world(B, x, y, z, out) {
    const g = B.n.group, r = g.rotation.y, c = Math.cos(r), s = Math.sin(r);
    return out.set(g.position.x + x * c + z * s, g.position.y + y, g.position.z - x * s + z * c);
  }
  function dir(B, x, y, z, out) {
    const r = B.n.group.rotation.y, c = Math.cos(r), s = Math.sin(r);
    return out.set(x * c + z * s, y, -x * s + z * c);
  }
  /* put that hand there: (x,y,z) in his own frame; n = where the back of the
     hand faces, a = where straight fingers would point (his frame) */
  function put(B, side, x, y, z, nx, ny, nz, ax, ay, az, pose, k) {
    const h = B.hands[side];
    h.on = true; h.k = k == null ? 1 : k; h.pose = pose || "grip";
    world(B, x, y, z, h.p); dir(B, nx, ny, nz, h.n); dir(B, ax, ay, az, h.a);
  }
  // the same with a world point
  function putW(B, side, pt, nx, ny, nz, ax, ay, az, pose, k) {
    const h = B.hands[side];
    h.on = true; h.k = k == null ? 1 : k; h.pose = pose || "grip";
    h.p.copy(pt); dir(B, nx, ny, nz, h.n); dir(B, ax, ay, az, h.a);
  }
  // the hips: y above the floor, z ahead of the spot he stands on, the body's pitch
  function root(B, y, z, rx, x) { const R = B.root; R.on = true; R.y = y; R.z = z || 0; R.rx = rx || 0; R.x = x || 0; }
  /* a foot on a point (his frame, the SOLE), solved from where the hips are
     now. side "l"/"r" are his own; psi = the foot's pitch (0 flat, + on the toes) */
  function foot(B, ch, T, side, x, y, z, psi) {
    const c = B.cur, hs = hsOf(ch), H = hipH(ch), left = side === "l";
    const w = c.w, rx = c.rx * w, ox = c.x * w, oy = mix(0, c.y - H * Math.cos(c.rx), w), oz = mix(0, c.z - H * Math.sin(c.rx), w);
    const sh = ((ch.profile && ch.profile.shoeH) || 0.2) * 0.12;
    const py = (y + sh) - oy, pz = z - oz, co = Math.cos(-rx), si = Math.sin(-rx);
    const my = (py * co - pz * si) / hs, mz = (py * si + pz * co) / hs, mx = (x - ox) / hs;
    const part = left ? ch.parts.rl : ch.parts.ll;
    const r = VP().legSolve(ch, mx - part.position.x, my - (ch.hipY || 1.27), mz);
    if (left) { T[RL_RX] = r.rx; T[RL_RY] = 0; T[RL_RZ] = r.rz; T[RL_K] = r.k; }
    else { T[LL_RX] = r.rx; T[LL_RY] = 0; T[LL_RZ] = r.rz; T[LL_K] = r.k; }
    B.psi[left ? 1 : 0] = psi == null ? 0 : psi;
  }
  function stand(B, ch, T, drop, lz, lw, rz, rw) {
    root(B, hipH(ch) - drop, 0, 0);
    foot(B, ch, T, "l", hipX(ch) + lw, 0, lz); foot(B, ch, T, "r", -hipX(ch) - rw, 0, rz);
  }
  function hipX(ch) { return ((ch.profile && ch.profile.hipX) || 0.14) * hsOf(ch); }
  function torso(T, rx, ry, rz) { T[B_RX] = rx; T[B_RY] = ry || 0; T[B_RZ] = rz || 0; T[B_PY] = 0; }
  function head(T, rx, ry, rz) { T[N_RX] = rx; T[N_RY] = ry || 0; T[N_RZ] = rz || 0; }
  function arm(T, side, x, out, e, y) { VP().arm(T, side === "l" ? 1 : -1, x, out, e, y || 0, 0); }
  function hang(T, fwd) { arm(T, "l", -0.12 - (fwd || 0), 0.1, -0.25 - (fwd || 0)); arm(T, "r", -0.12 - (fwd || 0), 0.1, -0.25 - (fwd || 0)); }

  const POSES = {};
  // the half of a pose that needs the body where it has just been put (the
  // mouth the spoon goes to, the back the bar lies on): run after the write
  const LATE = {};
  const RATE = { shadow: 28, slap: 26, shoot: 22, play: 18, serve: 18, eat: 18, guard: 18, dribble: 20 };

  /* ============================================================
     CHOW
     ============================================================ */
  /* THE TRAY IN HIS HANDS. p.lv = how far out it is pushed (0 held to the
     chest, 1 reached out to set down), p.y its height. Both hands come from
     under the short sides, thumbs on the rim. The tray itself is drawn where
     CBZ.lifePose.tray says, off the same numbers. */
  const TRAY = { y: 1.06, z: 0.36, hw: 0.215 };
  POSES.tray = function (ch, T, p, B) {
    const y = p.y != null ? p.y : TRAY.y, z = p.z != null ? p.z : TRAY.z, hx = p.x || 0;
    torso(T, p.lean != null ? p.lean : -0.03, p.turn || 0, 0);
    head(T, p.look != null ? p.look : 0.16, p.lookY || 0);
    arm(T, "l", -0.5, 0.05, -1.35); arm(T, "r", -0.5, 0.05, -1.35);
    if (p.one !== "r") put(B, "l", hx + TRAY.hw, y - 0.012, z, 0.45, -0.86, -0.1, -0.35, 0.12, 0.9, "cupover");
    if (p.one !== "l") put(B, "r", hx - TRAY.hw, y - 0.012, z, -0.45, -0.86, -0.1, 0.35, 0.12, 0.9, "cupover");
    return p.walk ? (ARML | ARMR | (p.lean != null ? BODY : 0)) : UPPER;
  };
  /* reach for something low or far with one hand (a tray off the stack, a cup,
     a load out of the drum) and draw it in: p.at world point, p.k 0..1 the
     reach, p.low how far he bends for it, p.both two hands */
  POSES.reach = function (ch, T, p, B) {
    const k = sm(p.k), low = p.low || 0;
    torso(T, 0.06 + (0.30 + low * 0.75) * k, (p.both ? 0 : p.side === "l" ? -0.25 : 0.25) * k, 0);
    head(T, 0.18 + 0.12 * k);
    hang(T, 0.25 * k);
    stand(B, ch, T, 0.01 + (0.04 + low * 0.30) * k, 0.14 * k, 0.03, -0.10 * k, 0.04);
    const s = p.side || "r", g = p.grip || "cupover";
    if (p.at) {
      if (p.both) {
        const w = p.w || 0.2;
        const r = B.n.group.rotation.y, cx = Math.cos(r) * w, cz = -Math.sin(r) * w;
        if (p.over) {                                          // from above, round a handle that lies across him
          putW(B, "l", _v.set(p.at.x + cx, p.at.y, p.at.z + cz), 0, 0.9, -0.4, 0, -0.45, 0.88, "grip", k);
          putW(B, "r", _v.set(p.at.x - cx, p.at.y, p.at.z - cz), 0, 0.9, -0.4, 0, -0.45, 0.88, "grip", k);
          return ALL;
        }
        putW(B, "l", _v.set(p.at.x + cx, p.at.y, p.at.z + cz), 0.7, -0.5, -0.3, -0.3, -0.2, 0.9, g, k);
        putW(B, "r", _v.set(p.at.x - cx, p.at.y, p.at.z - cz), -0.7, -0.5, -0.3, 0.3, -0.2, 0.9, g, k);
      } else putW(B, s, p.at, s === "l" ? 0.6 : -0.6, 0.55, -0.4, 0, -0.25, 1, g, k);
    }
    return ALL;
  };
  /* THE SERVER. One hand on the counter, the ladle in the other: down into the
     pan (k 0..0.3), lifted level (0.3..0.45), carried across the counter over
     the tray (..0.65), tipped (..0.78), and back. p.pan / p.tray world points. */
  POSES.serve = function (ch, T, p, B) {
    const k = p.k, dip = Math.sin(PI * seg(k, 0, 0.36)), out = seg(k, 0.36, 0.62) * (1 - seg(k, 0.78, 1)), tip = seg(k, 0.6, 0.7) * (1 - seg(k, 0.76, 0.9));
    torso(T, 0.10 + 0.14 * dip + 0.24 * out, (p.turn || 0) * out, 0);
    head(T, 0.26 + 0.05 * dip, (p.turn || 0) * 0.5);
    stand(B, ch, T, 0.02 + 0.02 * out, 0.10 + 0.06 * out, 0.05, -0.08, 0.05);
    arm(T, "l", -0.35, 0.12, -0.7); arm(T, "r", -0.6, 0.1, -1.0);
    put(B, "l", 0.26, 0.945, 0.30, 0, 1, 0, 0.2, 0, 1, "plant", 1);
    if (p.pan && p.tray) {
      const h = B.hands.r, x = mix(p.pan.x, p.tray.x, out), z = mix(p.pan.z, p.tray.z, out);
      const y = mix(p.pan.y, p.tray.y, out) + 0.12 - 0.09 * dip * (1 - out) + 0.05 * Math.sin(PI * out);
      // the fist is a ladle's length back toward him from the bowl
      const gx = B.n.group.position.x - x, gz = B.n.group.position.z - z, gl = Math.hypot(gx, gz) || 1;
      h.on = true; h.k = 1; h.pose = "grip";
      h.p.set(x + gx / gl * 0.36, y + 0.07, z + gz / gl * 0.36);
      dir(B, -0.55 - 0.5 * tip, 0.8 - 1.3 * tip, 0.1, h.n); dir(B, 0.62, 0.22, 0.75, h.a);
      if (!p.bowl) p.bowl = new THREE.Vector3();
      p.bowl.set(x, y - 0.045, z); p.tip = tip; p.full = k > 0.22 && k < 0.68;
    }
    return ALL;
  };
  /* EATING OFF A TRAY, seated: forearm round it, head down over it, the spoon
     in the other fist. p.k is one mouthful: scoop (0..0.35), up (..0.55), in
     the mouth (..0.66), down (..0.85), chew. p.food world point he is digging in. */
  const _m = new THREE.Vector3();
  function mouth(ch, out) {
    const hk = ((ch.profile && ch.profile.headSize) || 0.6) / 0.6;
    ch.neck.updateWorldMatrix(true, false);
    return ch.neck.localToWorld(out.set(0, 0.17 * hk, 0.36 * hk));
  }
  POSES.eat = function (ch, T, p, B) {
    const k = p.k, up = seg(k, 0.33, 0.55) * (1 - seg(k, 0.66, 0.86)), dig = Math.sin(PI * seg(k, 0.02, 0.33));
    const chew = k > 0.62 ? Math.sin(B.t * 11) * 0.018 : 0;
    torso(T, 0.30 + 0.10 * up + 0.03 * dig, 0.05, 0);
    head(T, (p.up || 0) ? -0.12 : 0.22 - 0.12 * up + chew, p.lookY || 0, 0);
    arm(T, "l", -0.6, 0.2, -1.2); arm(T, "r", -0.6, 0.1, -1.3);
    // the guarding arm lies on the table round the far side of his tray
    put(B, "l", 0.10, (p.ty || 0.80) + 0.01, (p.tz || 0.42) + 0.235, 0.15, 0.98, 0, -0.95, 0, 0.20, "plant", 1);
    p.upK = up; p.dig = dig;
    return UPPER;
  };
  const _v2 = new THREE.Vector3();
  LATE.eat = function (ch, p, B) {
    if (!p.food) return;
    const h = B.hands.r, up = p.upK; mouth(ch, _m);
    h.on = true; h.k = 1; h.pose = "grip";
    // the bowl of the spoon is 13 cm past the fist
    _v.set(mix(p.food.x, _m.x, up), mix(p.food.y + 0.022 + 0.03 * (1 - p.dig), _m.y - 0.012, up) + Math.sin(PI * up) * 0.03, mix(p.food.z, _m.z, up));
    if (!p.bowl) p.bowl = new THREE.Vector3();
    p.bowl.copy(_v);
    // down at the tray the fist is over the spoon; at the mouth it is below and beside it
    dir(B, mix(0.7, 0.72, up), mix(-0.1, 0.66, up), mix(0.65, -0.15, up), h.a); dir(B, mix(-0.3, -0.25, up), mix(0.85, 0.30, up), mix(-0.25, 0.95, up), h.n);
    h.p.copy(_v).add(dir(B, mix(-0.105, -0.12, up), mix(0.055, -0.045, up), mix(-0.055, 0.045, up), _v2));
  };
  /* knocking what is left off the tray: over the barrel, two bangs on the rim */
  POSES.scrape = function (ch, T, p, B) {
    const k = p.k, over = seg(k, 0, 0.25) * (1 - seg(k, 0.82, 1)), bang = Math.max(0, Math.sin(PI * 4 * c01((k - 0.35) / 0.4))) * over;
    torso(T, 0.10 + 0.16 * over + 0.05 * bang, 0, 0); head(T, 0.3);
    arm(T, "l", -0.6, 0.1, -1.1); arm(T, "r", -0.6, 0.1, -1.1);
    p.tilt = 1.25 * over; p.y = mix(TRAY.y, 1.14 - 0.07 * bang, over); p.z = mix(TRAY.z, 0.46, over);
    const c = Math.cos(p.tilt);
    put(B, "l", 0.215, p.y, p.z, 0.8, -0.5 * c, -0.3, -0.2, -0.4, 0.9, "cupover"); put(B, "r", -0.215, p.y, p.z, -0.8, -0.5 * c, -0.3, 0.2, -0.4, 0.9, "cupover");
    return UPPER;
  };

  /* ============================================================
     THE WEIGHT PILE
     ============================================================ */
  /* BENCH PRESS. His group stays where he stood at the foot of the bench, his
     back to it; p.sit takes his hips down onto the end (p.sz behind him) and
     p.lie back along the pad (p.hz). p.f0 / p.f1 are where his feet stood and
     where they end up. p.pad is the pad's height, p.bar how high the bar is off
     his chest 0..1, p.rack 0..1 the bar still on its hooks (p.hook = {y, z} of
     the racked bar in his frame), p.tilt a tired bar. */
  const PRESS = { grip: 0.36, low: 0.30, top: 0.605, back: 0.13 };
  POSES.bench = function (ch, T, p, B) {
    const lie = sm(p.lie), sit = sm(p.sit == null ? 1 : p.sit), pad = p.pad || 0.52, H = hipH(ch);
    // where his hips are, off the spot he stood on: down onto the end, then up the pad
    const hz = mix((p.sz || 0) * sit, p.hz || 0, lie);
    root(B, mix(mix(H - 0.02, pad + 0.13, sit) - 0.05 * Math.sin(PI * sit), pad + PRESS.back, lie), hz, -PI / 2 * lie);
    const arch = lie * (p.strain || 0) * 0.10;
    torso(T, (1 - lie) * (0.10 * sit + 0.42 * Math.sin(PI * sit) + 0.15 * Math.sin(PI * c01(p.lie))) - arch, 0, 0);
    head(T, (1 - lie) * 0.1 + lie * 0.12 + arch, 0);
    // the feet stay where they stood; then one after the other they come in under his knees
    const a = seg(p.lie, 0.30, 0.62), b = seg(p.lie, 0.62, 0.95), f0 = p.f0 || 0, f1 = p.f1 || 0, fx = hipX(ch) + 0.05;
    foot(B, ch, T, "l", mix(fx, 0.27, a), 0.07 * Math.sin(PI * a), mix(f0, f1, a)); foot(B, ch, T, "r", -mix(fx, 0.27, b), 0.07 * Math.sin(PI * b), mix(f0 + 0.05, f1, b));
    // hands to the pad on the way down, then up
    arm(T, "l", mix(-0.12 - 0.45 * sit, -1.45, lie), 0.35, mix(-0.3 - 0.4 * sit, -0.9, lie)); arm(T, "r", mix(-0.12 - 0.45 * sit, -1.45, lie), 0.35, mix(-0.3 - 0.4 * sit, -0.9, lie));
    // where the bar is, his frame: from the hooks to over his chest
    const sz = (p.hz || 0) - (shoulderH(ch) - H), sy = pad + PRESS.back;
    const by = sy + mix(PRESS.low, PRESS.top, p.bar || 0), bz = sz + mix(0.13, 0.04, p.bar || 0);
    const hk = p.hook, r = hk ? sm(p.rack) : 0;
    const arc = Math.sin(PI * r) * 0.06;
    p.by = hk ? mix(by, hk.y, r) + arc : by; p.bz = hk ? mix(bz, hk.z, r) : bz;
    const g = p.grab != null ? sm(p.grab) : lie, tl = p.tilt || 0;
    if (g > 0.02) {
      put(B, "l", PRESS.grip, p.by + tl, p.bz, 0, 0.25, -1, 0, 1, 0.1, "grip", g);
      put(B, "r", -PRESS.grip, p.by - tl, p.bz, 0, 0.25, -1, 0, 1, 0.1, "grip", g);
    }
    return ALL;
  };
  /* THE SPOTTER, stood over the rack end facing him: hands ready under the bar
     (p.k = 0), closing on it and hauling with him when he is stuck (p.k = 1).
     p.bar {y, z} in the spotter's own frame. */
  POSES.spot = function (ch, T, p, B) {
    const k = sm(p.k), b = p.bar || { y: 1.1, z: 0.5 };
    const low = c01((1.12 - b.y) / 0.5);
    torso(T, 0.22 + 0.28 * low, 0, 0); head(T, 0.42);
    stand(B, ch, T, 0.05 + 0.10 * low + 0.03 * k, 0.12, 0.10, -0.12, 0.10);
    arm(T, "l", -0.8, 0.1, -0.6); arm(T, "r", -0.8, 0.1, -0.6);
    const y = Math.min(b.y - 0.10 * (1 - k), 1.30), z = Math.min(0.62, b.z);
    put(B, "l", 0.16, y, z, 0.2, -0.95, 0.1, 0.1, 0.1, 1, k > 0.5 ? "grip" : "cupover");
    put(B, "r", -0.16, y, z, -0.2, -0.95, 0.1, -0.1, 0.1, 1, k > 0.5 ? "grip" : "cupover");
    return ALL;
  };
  /* ON THE BAR. p.k 0 hung at full stretch, 1 chin over it. p.bar its height;
     p.z where it is ahead of him; p.grab 0..1 the jump up to it. The body
     swings a little and the knees come up as he pulls. */
  POSES.pullup = function (ch, T, p, B) {
    const k = c01(p.k), g = sm(p.grab == null ? 1 : p.grab), S = shoulderH(ch) - hipH(ch), H = hipH(ch), bar = p.bar || 2.25;
    const tired = p.strain || 0, wob = Math.sin(B.t * 13) * 0.012 * tired * Math.sin(PI * k);
    const sh = bar - mix(0.645, 0.155, k);                     // shoulder height
    const lean = mix(0.02, -0.20, k);
    const y = mix(H - 0.10 * Math.sin(PI * c01((p.grab || 0) * 1.6)), sh - S * Math.cos(lean), g);
    root(B, y, mix(0, (p.z || 0) - mix(0.02, 0.16, k) - S * Math.sin(lean) * 0.4, g) + Math.sin(B.t * 1.9) * 0.02 * g, lean * g, wob);
    torso(T, mix(0.04, -0.10, k), 0, wob * 2); head(T, mix(-0.32, 0.02, k) * g, 0);
    if (g > 0.35) {
      const cr = 0.35 + 0.5 * k + 0.25 * tired * Math.sin(PI * k);
      T[LL_RX] = -0.10 - 0.18 * k; T[LL_RY] = 0; T[LL_RZ] = -0.03; T[LL_K] = 0.5 + cr; T[RL_RX] = -0.02 - 0.12 * k; T[RL_RY] = 0; T[RL_RZ] = 0.03; T[RL_K] = 0.65 + cr;
      B.psi[0] = B.psi[1] = null;
    } else { foot(B, ch, T, "l", hipX(ch), 0, 0.03, 0.5 * g); foot(B, ch, T, "r", -hipX(ch), 0, -0.03, 0.5 * g); }
    arm(T, "l", -2.7, 0.25, -0.3); arm(T, "r", -2.7, 0.25, -0.3);
    const h = p.grab == null ? 1 : sm(p.grab * 2.2);
    put(B, "l", 0.30, bar, p.z || 0, 0, 0.35, -1, 0, 1, 0.25, "grip", h); put(B, "r", -0.30, bar, p.z || 0, 0, 0.35, -1, 0, 1, 0.25, "grip", h);
    return ALL;
  };
  /* BETWEEN THE DIP BARS. p.k 0 locked out on straight arms, 1 at the bottom. */
  POSES.dip = function (ch, T, p, B) {
    const k = c01(p.k), g = sm(p.grab == null ? 1 : p.grab), H = hipH(ch), S = shoulderH(ch) - H, bar = p.bar || 1.25, w = p.w || 0.28;
    const lean = mix(0.10, 0.42, k), sh = bar + mix(0.585, 0.30, k);
    root(B, mix(H, sh - S * Math.cos(lean), g), mix(0, -S * Math.sin(lean) * 0.75, g), lean * g);
    torso(T, 0.05, 0, Math.sin(B.t * 12) * 0.01 * (p.strain || 0)); head(T, 0.10 - 0.25 * k, 0);
    const kn = 1.35 * g + 0.1;
    if (g > 0.3) { T[LL_RX] = 0.05 * g; T[LL_RY] = 0; T[LL_RZ] = 0; T[LL_K] = kn; T[RL_RX] = -0.05 * g; T[RL_RY] = 0; T[RL_RZ] = 0; T[RL_K] = kn + 0.15; B.psi[0] = B.psi[1] = null; }
    else { foot(B, ch, T, "l", hipX(ch), 0, 0.04); foot(B, ch, T, "r", -hipX(ch), 0, -0.04); }
    arm(T, "l", 0, 0.1, -0.2); arm(T, "r", 0, 0.1, -0.2);
    put(B, "l", w, bar + 0.012, 0.02, 0.15, 1, 0, -0.1, -0.1, 1, "grip", Math.min(1, g * 1.6)); put(B, "r", -w, bar + 0.012, 0.02, -0.15, 1, 0, 0.1, -0.1, 1, "grip", Math.min(1, g * 1.6));
    return ALL;
  };
  /* PUSH-UPS. p.down 0..1 is getting onto the floor (squat, hands down, feet
     back), p.k 0 arms locked, 1 chest at the floor. The toes stay put. */
  POSES.pushup = function (ch, T, p, B) {
    const d = c01(p.down), k = c01(p.k), H = hipH(ch), L = shoulderH(ch), toe = 0.155;
    const squat = sm(d / 0.45), out = sm((d - 0.45) / 0.55);
    const sag = (p.strain || 0) * 0.05 * k;
    const sy = mix(0.635, 0.225, sm(k));                                      // shoulder height
    const th = Math.acos(c01((sy - toe) / L));                                // the plank's pitch
    const feetZ = -0.98;                                                     // the toes, behind his hands
    const y0 = mix(H, 0.42, squat), z0 = -0.06 * squat - 0.18 * squat, r0 = 0.55 * squat;
    const y1 = toe + H * Math.cos(th) - sag, z1 = feetZ + H * Math.sin(th);
    root(B, mix(y0, y1, out), mix(z0, z1, out), mix(r0, th, out));
    torso(T, mix(0.45 * squat, 0.02, out), 0, 0); head(T, mix(0.2, -0.38, out), 0);
    if (out > 0.02) {
      const step = Math.sin(PI * out) * 0.05;
      foot(B, ch, T, "l", hipX(ch), step, mix(0.05, feetZ + 0.02, out), 1.2 * out); foot(B, ch, T, "r", -hipX(ch), 0, mix(0.0, feetZ + 0.02, sm(out * 1.4)), 1.2 * out);
      if (out > 0.95) { T[LL_RX] = T[RL_RX] = -sag * 1.2; T[LL_K] = T[RL_K] = 0.03; T[LL_RZ] = -0.02; T[RL_RZ] = 0.02; B.psi[0] = B.psi[1] = "toe"; }
    } else { foot(B, ch, T, "l", hipX(ch) + 0.04, 0, 0.05, 0.25 * squat); foot(B, ch, T, "r", -hipX(ch) - 0.04, 0, 0, 0.25 * squat); }
    arm(T, "l", -1.2 * squat, 0.15, -0.4); arm(T, "r", -1.2 * squat, 0.15, -0.4);
    const hz = 0.36;
    if (squat > 0.05) { put(B, "l", 0.29, 0.012, hz, 0, 1, 0, -0.1, 0, 1, "plant", squat); put(B, "r", -0.29, 0.012, hz, 0, 1, 0, 0.1, 0, 1, "plant", squat); }
    return ALL;
  };
  /* THE SQUAT RACK: the bar across his back. p.k 0 stood, 1 thighs level. */
  POSES.squat = function (ch, T, p, B) {
    const k = sm(p.k), H = hipH(ch), g = sm(p.grab == null ? 1 : p.grab);
    const duck = Math.sin(PI * g) * 0.10;
    const drop = 0.03 + 0.40 * k + duck, back = -0.20 * k;
    root(B, H - drop, back, 0);
    torso(T, 0.10 + 0.55 * k, 0, Math.sin(B.t * 11) * 0.01 * (p.strain || 0)); head(T, -0.05 - 0.45 * k, 0);
    foot(B, ch, T, "l", 0.21, 0, 0.05); foot(B, ch, T, "r", -0.21, 0, 0.05);
    arm(T, "l", 0.1, 0.5, -2.2); arm(T, "r", 0.1, 0.5, -2.2);
    p.g = g;
    return ALL;
  };
  LATE.squat = function (ch, p, B) {
    // the bar sits on the back of his shoulders wherever they have gone
    const g = p.g;
    ch.body.updateWorldMatrix(true, false);
    if (!p.pt) p.pt = new THREE.Vector3();
    ch.body.localToWorld(p.pt.set(0, ch.parts.la.position.y + 0.12, -0.19));
    if (g > 0.05) for (const s of [1, -1]) {
      dir(B, s * 0.38, 0, 0, _v2);
      const h = B.hands[s > 0 ? "l" : "r"]; h.on = true; h.k = g; h.pose = "grip";
      h.p.copy(p.pt).add(_v2); dir(B, 0, 0.3, -1, h.n); dir(B, -s * 0.1, 1, 0.2, h.a);
    }
  };
  /* A DUMBBELL IN EACH HAND, one arm at a time. p.k one rep, p.side whose. */
  POSES.curl = function (ch, T, p, B) {
    const up = sm(Math.sin(PI * c01(p.k))), l = p.side === "l" ? up : 0, r = p.side === "l" ? 0 : up, st = p.strain || 0;
    stand(B, ch, T, 0.02, 0.05, 0.06, -0.04, 0.06);
    torso(T, -0.02 - 0.10 * st * up, 0, (r - l) * 0.05); head(T, 0.12, (l - r) * 0.18);
    arm(T, "l", -0.02 - 0.28 * l, 0.12, -0.22 - 1.95 * l, 0); arm(T, "r", -0.02 - 0.28 * r, 0.12, -0.22 - 1.95 * r, 0);
    B.fist = true;
    return ALL;
  };
  // hands on his knees, getting his breath
  POSES.blown = function (ch, T, p, B) {
    const br = Math.sin(B.t * 4.2);
    stand(B, ch, T, 0.09, 0.06, 0.09, -0.02, 0.09);
    torso(T, 0.62 + 0.035 * br, 0, 0); head(T, -0.10 + 0.05 * br, 0);
    arm(T, "l", -0.9, 0.15, -0.3); arm(T, "r", -0.9, 0.15, -0.3);
    put(B, "l", 0.17, 0.53, 0.16, 0.3, 0.75, 0.6, -0.2, -0.7, 0.4, "plant"); put(B, "r", -0.17, 0.53, 0.14, -0.3, 0.75, 0.6, 0.2, -0.7, 0.4, "plant");
    return ALL;
  };
  /* loosening up: arms overhead, across, then a slow neck roll. p.k 0..1 */
  POSES.stretch = function (ch, T, p, B) {
    const k = p.k, a = seg(k, 0, 0.12) * (1 - seg(k, 0.32, 0.42)), b = seg(k, 0.42, 0.52) * (1 - seg(k, 0.72, 0.82)), c = seg(k, 0.8, 0.86) * (1 - seg(k, 0.95, 1));
    stand(B, ch, T, 0.01, 0.02, 0.05 + 0.05 * a, 0, 0.05 + 0.05 * a);
    const lean = Math.sin(seg(k, 0.12, 0.32) * PI * 2) * 0.22;
    torso(T, -0.06 * a, 0.35 * b, lean * a); head(T, -0.18 * a + 0.22 * c * Math.cos(B.t * 3), 0.3 * b, 0.28 * c * Math.sin(B.t * 3));
    arm(T, "l", mix(-0.1, -2.95, a) - 1.35 * b, mix(0.12, -0.20, a) - 0.35 * b, -0.2 - 0.15 * a); arm(T, "r", mix(-0.1, -2.95, a) - 0.9 * b, mix(0.12, -0.20, a), -0.2 - 0.15 * a - 1.5 * b);
    return ALL;
  };
  /* SHADOW BOXING. p.k runs one combination: jab, cross, hook, slip away. */
  POSES.shadow = function (ch, T, p, B) {
    const k = p.k, jab = Math.sin(PI * c01((k - 0.10) / 0.16)), cross = Math.sin(PI * c01((k - 0.27) / 0.18)), hook = Math.sin(PI * c01((k - 0.47) / 0.18)), slip = Math.sin(PI * c01((k - 0.70) / 0.26));
    const J = Math.max(0, jab), C = Math.max(0, cross), K = Math.max(0, hook), S = Math.max(0, slip), bob = Math.abs(Math.sin(B.t * 5)) * 0.022;
    stand(B, ch, T, 0.07 + bob + 0.12 * S, 0.17 + 0.04 * J, 0.06, -0.19, 0.08);
    torso(T, 0.12 + 0.05 * C + 0.12 * S, 0.30 - 0.28 * J + 0.62 * C - 0.85 * K, 0.18 * S); head(T, 0.06, -0.30 + 0.24 * J - 0.5 * C + 0.6 * K, 0.1 * S);
    arm(T, "l", -0.75 - 0.80 * J - 0.75 * K, 0.12 + 0.75 * K, -2.0 + 1.9 * J + 0.55 * K, 0.0); arm(T, "r", -0.75 - 0.80 * C, 0.12, -2.05 + 1.95 * C, 0.0);
    B.fist = true;
    return ALL;
  };

  /* ============================================================
     THE BALL
     ============================================================ */
  // walking or running it up: p.hand the dribbling hand's height 0 (at the
  // floor end of the push) .. 1 (the ball met at the waist), p.side whose
  POSES.dribble = function (ch, T, p, B) {
    const s = p.side || "r", h = p.hand;
    torso(T, 0.24, s === "r" ? -0.10 : 0.10, 0); head(T, -0.10, p.lookY || 0);
    arm(T, s, mix(-0.28, -0.62, h), 0.22, mix(-0.55, -1.12, h)); arm(T, s === "r" ? "l" : "r", -0.7, 0.38, -1.1);
    return BODY | ARML | ARMR;
  };
  // the ball held in both hands at the chest (p.at world), or raised over the
  // head to shoot: p.k 0 gathered, 0.45 sunk into the knees, 1 let go off the fingers
  POSES.shoot = function (ch, T, p, B) {
    const k = c01(p.k), dip = Math.sin(PI * c01(k / 0.6)), rise = seg(k, 0.42, 0.78), rel = seg(k, 0.76, 0.92);
    const jump = p.jump || 0;
    root(B, hipH(ch) - 0.02 - 0.17 * dip * (1 - rise) + jump, 0, -0.03 * rise);
    torso(T, 0.16 * dip * (1 - rise) - 0.03 * rise, -0.08, 0); head(T, -0.22 * rise - 0.08, 0);
    if (jump > 0.02) { T[LL_RX] = 0.05; T[LL_K] = 0.25; T[LL_RY] = T[RL_RY] = T[LL_RZ] = T[RL_RZ] = 0; T[RL_RX] = -0.08; T[RL_K] = 0.4; B.psi[0] = B.psi[1] = 0.7; }
    else { foot(B, ch, T, "l", hipX(ch) + 0.03, 0, -0.04, 0.5 * rise); foot(B, ch, T, "r", -hipX(ch) - 0.03, 0, 0.09, 0.5 * rise); }
    arm(T, "l", mix(-0.75, -2.45, rise), 0.05 + 0.18 * rel, mix(-1.5, -0.85, rise)); arm(T, "r", mix(-0.75, -2.62, rise), 0.05, mix(-1.5, mix(-1.35, -0.10, rel), rise));
    if (p.at && rel < 0.5) {
      const w = 0.115;
      const r = B.n.group.rotation.y, cx = Math.cos(r), cz = -Math.sin(r), sx = Math.sin(r), szz = Math.cos(r);
      // the shooting hand goes under and behind it, the other rides its side
      const u = rise, hl = B.hands.l, hr = B.hands.r;
      hl.on = hr.on = true; hl.pose = hr.pose = "plant"; hl.k = 1 - rel; hr.k = 1;
      hl.p.set(p.at.x + cx * w, p.at.y, p.at.z + cz * w); dir(B, 1, 0, 0, hl.n); dir(B, 0, 0.7, 0.7 - 0.4 * u, hl.a);
      hr.p.set(p.at.x - cx * w * (1 - u) - sx * w * 0.75 * u, p.at.y - w * 0.66 * u, p.at.z - cz * w * (1 - u) - szz * w * 0.75 * u);
      dir(B, -1 + u, -0.65 * u, -0.8 * u, hr.n); dir(B, 0, mix(0.7, 0.85, u), mix(0.7, 0.5, u) - 0.9 * u, hr.a);
    }
    return ALL;
  };
  // two hands on it, chest high (caught, about to pass): p.k the push of a pass
  POSES.holdball = function (ch, T, p, B) {
    const k = c01(p.k || 0), z = 0.30 + 0.30 * k, y = 1.18 + 0.04 * k, w = 0.118;
    torso(T, 0.12 + 0.12 * k, 0, 0); head(T, -0.05, p.lookY || 0);
    arm(T, "l", -0.8, 0.12, -1.4); arm(T, "r", -0.8, 0.12, -1.4);
    p.z = z; p.y = y;
    if (k < 0.9) { put(B, "l", w, y, z, 1, 0.1, -0.25, 0, 0.35, 1, "plant"); put(B, "r", -w, y, z, -1, 0.1, -0.25, 0, 0.35, 1, "plant"); }
    return UPPER;
  };
  // hands up on the man with the ball / waiting for a rebound: p.up 0 low and
  // wide, 1 both arms straight up; p.jump metres off the floor
  POSES.guard = function (ch, T, p, B) {
    const u = c01(p.up || 0), j = p.jump || 0;
    torso(T, mix(0.30, 0.02, u), 0, 0); head(T, mix(-0.22, -0.35, u), p.lookY || 0);
    const sw = Math.sin(B.t * 6.5) * 0.12 * (1 - u);
    arm(T, "l", mix(-0.75 + sw, -2.9, u), mix(0.75, 0.08, u), mix(-0.75, -0.08, u)); arm(T, "r", mix(-0.75 - sw, -2.9, u), mix(0.75, 0.08, u), mix(-0.75, -0.08, u));
    if (j > 0.01) {
      root(B, hipH(ch) + j, 0, 0);
      T[LL_RX] = 0.10; T[LL_K] = 0.45; T[RL_RX] = -0.12; T[RL_K] = 0.6; T[LL_RY] = T[RL_RY] = 0; T[LL_RZ] = -0.04; T[RL_RZ] = 0.04; B.psi[0] = B.psi[1] = 0.8;
      return ALL;
    }
    if (p.crouch) { stand(B, ch, T, 0.12, 0.10, 0.16, -0.08, 0.16); return ALL; }
    return UPPER;
  };
  // handball: the open hand swung through the ball. p.k 0..1, contact at 0.55
  POSES.slap = function (ch, T, p, B) {
    const k = c01(p.k), wind = seg(k, 0, 0.38), hit = seg(k, 0.38, 0.62), out = seg(k, 0.62, 1), s = p.side || "r", o = s === "r" ? 1 : -1;
    torso(T, 0.14 + 0.16 * hit * (1 - out), o * (-0.55 * wind + 1.15 * hit) * (1 - 0.6 * out), 0); head(T, 0.0, -o * 0.4 * (wind - hit));
    arm(T, s, 0.95 * wind - 2.35 * hit + 0.6 * out, 0.35, -0.35 - 0.5 * wind * (1 - hit)); arm(T, s === "r" ? "l" : "r", -0.6 * wind, 0.35, -0.8);
    if (p.at && hit > 0.2 && out < 0.3) putW(B, s, p.at, -o * 0.2, 0.2, -0.95, o * -0.4, -0.75, 0.3, "open", 0.8 * Math.sin(PI * c01((k - 0.38) / 0.36)));
    return UPPER;
  };

  /* ============================================================
     THE TABLE, THE PHONE, THE WORK, THE CELL
     ============================================================ */
  /* SAT AT A GAME, forearms on the table edge. p.k one play: pick the piece
     off his own row (0..0.3), over (..0.5), slam it down (..0.58), back. p.from
     / p.to world points; p.wash 0..1 both palms swirling the pieces; p.knock. */
  POSES.play = function (ch, T, p, B) {
    const k = p.k == null ? 1 : c01(p.k), y = p.ty || 0.77, wash = p.wash || 0;
    const go = seg(k, 0.26, 0.48) * (1 - seg(k, 0.66, 0.95)), lift = Math.sin(PI * seg(k, 0.2, 0.56)), hit = seg(k, 0.50, 0.57) * (1 - seg(k, 0.6, 0.72));
    torso(T, 0.20 + 0.16 * go + 0.05 * wash, 0.06, 0.02 * Math.sin(B.t * 0.7 + (p.seed || 0) * 6)); head(T, 0.20 + (p.nod || 0), p.lookY || 0);
    arm(T, "l", -0.6, 0.15, -1.2); arm(T, "r", -0.6, 0.15, -1.2);
    if (wash > 0.02) {
      const a = B.t * 7.5 + (p.seed || 0) * 6, r = 0.07 * wash;
      put(B, "l", 0.12 + Math.cos(a) * r, y + 0.02, 0.42 + Math.sin(a) * r, 0, 1, 0.1, -0.3, 0, 1, "plant"); put(B, "r", -0.12 - Math.cos(a) * r, y + 0.02, 0.42 + Math.sin(a) * r, 0, 1, 0.1, 0.3, 0, 1, "plant");
      return UPPER;
    }
    put(B, "l", 0.17, y + 0.02, 0.27, 0.35, 0.94, 0, -0.9, 0, 0.45, "plant");
    if (p.from && p.to) {
      const h = B.hands.r; h.on = true; h.k = 1; h.pose = "card";
      h.p.set(mix(p.from.x, p.to.x, go), mix(p.from.y, p.to.y, go) + 0.015 + 0.20 * lift * (p.hard || 0.6) - 0.01 * hit, mix(p.from.z, p.to.z, go));
      dir(B, -0.35, 0.85, -0.25, h.n); dir(B, 0.35, -0.35, 1, h.a);
    } else put(B, "r", -0.16, y + 0.02, 0.28, -0.35, 0.94, 0, 0.9, 0, 0.45, "plant");
    return UPPER;
  };
  /* ON THE WALL PHONE: the handset at his ear, the other forearm up on the
     housing, weight on one leg. p.k 0..1 the reach and the lift, p.set true once
     it is in his hand; p.talk 0..1 he is talking with the free hand. */
  POSES.phone = function (ch, T, p, B) {
    const k = p.k, ear = p.set ? seg(k, 0.45, 1) : 0, tk = p.talk || 0, up = p.hot || 0;
    stand(B, ch, T, 0.02, 0.10, 0.03, -0.05, 0.06);
    torso(T, 0.12 - 0.10 * up, 0.12, 0.05); head(T, 0.10 + 0.05 * Math.sin(B.t * 1.3) - 0.2 * up, -0.12, 0.10);
    arm(T, "l", -0.7, 0.15, -1.9); arm(T, "r", -0.9 - 0.35 * tk, 0.30, -1.35 + 0.5 * tk * Math.sin(B.t * 4.1));
    if (!ear && p.at) putW(B, "l", p.at, 0.75, 0.2, -0.6, 0.1, 0.25, 1, "grip", sm(k / 0.4));
    B.phone = ear;
    if (p.lean && tk < 0.1) put(B, "r", -0.20, 1.52, p.lean, -0.1, 0.1, -1, -0.1, 1, 0.1, "plant", ear);
    return ALL;
  };
  /* THE MOP. Both fists on the handle, the head swung side to side ahead of
     him in long flat passes; the hips go with it. p.ph the phase of the pass,
     p.press 1 = working it in the wringer. Writes p.head (his frame, on the
     floor) and p.top (the end of the handle) for the mop itself. */
  POSES.mop = function (ch, T, p, B) {
    const a = Math.sin(p.ph), v = Math.cos(p.ph), pr = p.press || 0;
    const hx = 0.52 * a * (1 - pr), hz = mix(0.98 - 0.12 * a * a, 0.62, pr);
    if (!p.head) { p.head = new THREE.Vector3(); p.top = new THREE.Vector3(); }
    const ax = -0.12 + 0.10 * a, ay = mix(1.22, 1.30 - 0.16 * Math.max(0, v), pr), az = mix(0.20, 0.36, pr);          // the top hand
    p.head.set(hx, pr ? 0.26 : 0.015, hz); p.top.set(ax, ay, az);
    const u = 0.42, bx = mix(ax, hx, u), by = mix(ay, p.head.y, u), bz = mix(az, hz, u);
    torso(T, 0.26 + 0.05 * Math.abs(v), 0.22 * a, 0.05 * a); head(T, 0.28, 0.16 * a);
    stand(B, ch, T, 0.05, 0.14, 0.05 + 0.02 * a, -0.10, 0.05 - 0.02 * a);
    arm(T, "l", -0.7, 0.2, -1.0); arm(T, "r", -0.7, 0.2, -1.3);
    put(B, "r", ax, ay, az, -0.5, 0.75, -0.3, 0.8, 0.2, 0.55, "grip"); put(B, "l", bx, by, bz, 0.75, 0.2, 0.35, -0.7, 0.35, 0.6, "grip");
    return p.walk ? UPPER : ALL;
  };
  /* A LOAD OF WASH hugged to the chest in both arms (p.k), carried or tipped */
  POSES.load = function (ch, T, p, B) {
    const o = p.out || 0;
    torso(T, -0.06 + 0.42 * o, 0, 0); head(T, 0.06 + 0.2 * o);
    arm(T, "l", -0.85 - 0.3 * o, -0.02, -1.35 + 0.5 * o); arm(T, "r", -0.85 - 0.3 * o, -0.02, -1.35 + 0.5 * o);
    const y = 1.02 - 0.06 * o, z = 0.33 + 0.26 * o;
    put(B, "l", 0.17, y, z, 0.7, -0.7, 0.1, -0.7, 0.15, 0.7, "open"); put(B, "r", -0.17, y - 0.05, z, -0.7, -0.7, 0.1, 0.7, 0.15, 0.7, "open");
    return UPPER;
  };
  /* FOLDING at a table: hands out to the corners and in (p.k one fold), the
     cloth smoothed flat at the end */
  POSES.fold = function (ch, T, p, B) {
    const k = p.k, y = p.ty || 0.92, half = seg(k, 0, 0.3) * (1 - seg(k, 0.42, 0.5)), over = Math.sin(PI * seg(k, 0.12, 0.42)), wipe = Math.sin(PI * seg(k, 0.55, 0.95));
    torso(T, 0.20 + 0.06 * half, 0.1 * (wipe - over), 0); head(T, 0.36);
    stand(B, ch, T, 0.02, 0.06, 0.05, -0.04, 0.05);
    arm(T, "l", -0.6, 0.12, -1.0); arm(T, "r", -0.6, 0.12, -1.0);
    put(B, "l", mix(0.24, 0.05, half), y + 0.02 + 0.12 * over, 0.40, 0.3, 0.95, 0, -0.2, 0, 1, "plant");
    put(B, "r", mix(-0.24, -0.08, half) + 0.24 * wipe * 0.8, y + 0.02 + 0.10 * over, 0.40 + 0.06 * wipe, -0.3, 0.95, 0, 0.2, 0, 1, "plant");
    return ALL;
  };
  /* AT THE BASIN. p.k: both hands under the tap (0..0.4), the water up to the
     face twice (..0.8), hands wiped down the chest. p.y the rim, p.z ahead. */
  POSES.wash = function (ch, T, p, B) {
    const k = p.k, y = p.y || 0.86, z = p.z || 0.42, bend = seg(k, 0, 0.12) * (1 - seg(k, 0.84, 1));
    const lift = Math.max(Math.sin(PI * c01((k - 0.36) / 0.2)), Math.sin(PI * c01((k - 0.60) / 0.2)), 0), rub = Math.sin(B.t * 15) * 0.018;
    torso(T, 0.60 * bend, 0, 0); head(T, 0.12 + 0.34 * lift * bend, 0);
    stand(B, ch, T, 0.05 * bend, 0.06, 0.05, -0.06, 0.05);
    arm(T, "l", -0.5, 0.05, -1.2); arm(T, "r", -0.5, 0.05, -1.2);
    p.bend = bend; p.lift = lift; p.rub = rub;
    return ALL;
  };
  LATE.wash = function (ch, p, B) {
    const bend = p.bend, lift = p.lift, rub = p.rub, y = p.y || 0.86, z = p.z || 0.42;
    if (bend > 0.05) {
      mouth(ch, _m); const g = B.n.group, r = g.rotation.y;
      const fz = (_m.x - g.position.x) * Math.sin(r) + (_m.z - g.position.z) * Math.cos(r) + 0.05, fy = _m.y - g.position.y + 0.05;
      const hy = mix(y + 0.02 + rub * (1 - lift), fy + rub * lift, lift), hz = mix(z, fz, lift);
      put(B, "l", 0.045 + 0.02 * lift, hy, hz, 0.45, -0.8 + 0.6 * lift, 0.35 * lift, -0.1, 0.25 + 0.75 * lift, 0.8 - 0.6 * lift, "open", bend);
      put(B, "r", -0.045 - 0.02 * lift, hy + rub, hz, -0.45, -0.8 + 0.6 * lift, 0.35 * lift, 0.1, 0.25 + 0.75 * lift, 0.8 - 0.6 * lift, "open", bend);
    }
  };
  /* AT THE MIRROR over the basin, one hand on the rim, the other at his face.
     p.mode "shave": strokes down one cheek, under the chin, down the other, a
     rinse under the tap between; "teeth": small quick ones across the mouth.
     p.y the rim, p.z how far ahead it is. p.tip is where the blade is. */
  POSES.shave = function (ch, T, p, B) {
    const k = p.k, on = seg(k, 0, 0.07) * (1 - seg(k, 0.94, 1)), teeth = p.mode === "teeth";
    // eight strokes with a rinse in the middle; a brush just goes
    const n = Math.min(7.999, k * 8), i = n | 0, f = n - i, rinse = !teeth && i === 4 ? Math.sin(PI * c01(f)) : 0;
    p.on = on; p.rinse = rinse; p.i = i;
    p.f = teeth ? 0.5 + 0.5 * Math.sin(B.t * 17) : seg(f, 0.12, 0.72); p.off = teeth ? 0 : 1 - Math.sin(PI * c01(f / 0.84));
    p.side = teeth ? 0 : i < 3 ? -1 : i < 6 ? 0 : 1;
    torso(T, (0.22 + 0.20 * rinse) * on, 0, 0); head(T, (teeth ? 0.10 : p.side ? 0.02 : -0.22) * on + 0.25 * rinse, -0.38 * p.side * on * (1 - rinse), 0);
    stand(B, ch, T, 0.02, 0.06, 0.05, -0.06, 0.05);
    arm(T, "l", -0.5, 0.12, -0.7); arm(T, "r", -0.9, 0.35, -1.9);
    return ALL;
  };
  LATE.shave = function (ch, p, B) {
    if (p.on < 0.05) return;
    const y = p.y || 1.12, z = p.z || 0.6, g = B.n.group, r = g.rotation.y, c = Math.cos(r), s = Math.sin(r);
    put(B, "l", 0.22, y + 0.02, z - 0.20, 0.3, 0.9, -0.2, 0, -0.2, 1, "cupover", p.on);
    mouth(ch, _m); _m.x -= g.position.x; _m.y -= g.position.y; _m.z -= g.position.z;
    const mx = _m.x * c - _m.z * s, mz = _m.x * s + _m.z * c, sd = p.side, w = p.rinse;
    // where the edge is on his face
    const fx = p.mode === "teeth" ? mx - 0.03 + 0.05 * p.f : mx + sd * 0.058, fz = mz - (sd ? 0.045 : 0.004), fy = p.mode === "teeth" ? _m.y : sd ? _m.y + 0.055 - 0.085 * p.f : _m.y - 0.09 + 0.045 * p.f;
    if (!p.tip) p.tip = new THREE.Vector3();
    const tx = mix(fx, 0.02, w), ty = mix(fy, y + 0.05, w), tz = mix(fz + 0.03 * p.off, z, w);
    world(B, tx, ty, tz, p.tip);
    put(B, "r", tx - mix(0.055, 0.02, w), ty - mix(0.075, -0.09, w), tz + mix(0.055, -0.05, w), mix(-0.75, -0.6, w), mix(-0.2, 0.7, w), mix(0.6, -0.2, w), mix(0.45, 0.2, w), mix(0.85, -0.5, w), mix(0.1, 0.8, w), "card", p.on);
  };
  /* MAKING THE BUNK: bent over the mattress, the blanket pulled up and across
     (p.k 0..0.55), tucked down the side (..0.8), smoothed. p.y the mattress top,
     p.dir which way along the bed he is pulling it (+1 to his left), p.go how
     far he has gone along it (m): he side-steps it, a foot at a time */
  POSES.bunk = function (ch, T, p, B) {
    const k = p.k, y = p.y || 0.62, pull = seg(k, 0, 0.5), tuck = Math.max(0, Math.sin(PI * 3 * c01((k - 0.55) / 0.27))), wipe = seg(k, 0.82, 1), bend = seg(k, 0, 0.1) * (1 - seg(k, 0.95, 1)), d = p.dir || 1;
    torso(T, 0.95 * bend, d * mix(-0.35, 0.35, pull) * bend, 0); head(T, -0.10 * bend, 0);
    stand(B, ch, T, 0.12 * bend, 0.10, 0.08, -0.14, 0.08);
    const st = (p.go || 0) / 0.32, f = st - Math.floor(st);
    if (f > 0.01) for (const s of ["l", "r"]) {
      const lead = (s === "l") === (d > 0), q = lead ? c01(f * 2) : c01(f * 2 - 1), l = s === "l";
      foot(B, ch, T, s, (l ? 1 : -1) * (hipX(ch) + 0.08) + d * (sm(q) - f) * 0.32, 0.05 * Math.sin(PI * q), l ? 0.10 : -0.14);
    }
    arm(T, "l", -1.1, 0.12, -0.5); arm(T, "r", -1.1, 0.12, -0.5);
    const x = d * (mix(-0.34, 0.30, pull) - 0.5 * wipe * (1 - wipe)), yy = y + 0.03 + 0.10 * Math.sin(PI * pull) - 0.07 * tuck;
    put(B, "l", x + 0.16, yy, 0.50 - 0.10 * tuck, 0.1, 0.95, -0.2, 0, -0.1, 1, tuck > 0.1 || wipe > 0 ? "plant" : "fist", bend);
    put(B, "r", x - 0.16, yy, 0.50 - 0.10 * tuck, -0.1, 0.95, -0.2, 0, -0.1, 1, tuck > 0.1 || wipe > 0 ? "plant" : "fist", bend);
    return ALL;
  };
  /* A book or a sheet of paper in the lap, sat down. p.write: the right hand
     goes across it in lines; p.turn 0..1 the page going over */
  POSES.read = function (ch, T, p, B) {
    const tn = p.turn || 0, w = p.write;
    torso(T, 0.24 + (w ? 0.10 : 0), 0, 0); head(T, 0.42, w ? -0.06 : 0.04 * Math.sin(B.t * 0.8));
    arm(T, "l", -0.55, 0.08, -1.45); arm(T, "r", -0.55, 0.08, -1.45);
    if (!p.at) p.at = new THREE.Vector3();
    const y = p.y || 0.88, z = p.z || 0.36;
    world(B, 0, y, z, p.at);
    put(B, "l", 0.115, y - 0.03, z, 0.45, -0.85, 0, -0.35, 0.1, 0.9, "cupover");
    if (w) { const ln = (B.t * 0.45) % 1, row = (Math.floor(B.t * 0.45) % 7) * 0.014; put(B, "r", 0.055 - 0.13 * ln, y + 0.035 + 0.004 * Math.sin(B.t * 26), z + 0.06 - row, -0.35, 0.75, -0.4, 0.3, -0.35, 1, "card"); }
    else put(B, "r", -0.115 + 0.23 * tn, y - 0.03 + 0.07 * Math.sin(PI * tn) + (tn > 0.02 ? 0.05 : 0), z, -0.45, -0.85 + 1.4 * Math.min(1, tn * 6), 0, 0.35, 0.1, 0.9, tn > 0.02 ? "card" : "cupover");
    return UPPER;
  };
  /* cold and wet: arms round himself, shoulders up, a shiver in it */
  POSES.cold = function (ch, T, p, B) {
    const sh = Math.sin(B.t * 31) * 0.012 * (0.5 + 0.5 * Math.sin(B.t * 1.7));
    torso(T, 0.16 + sh, 0, sh); head(T, 0.18, p.lookY || 0);
    arm(T, "l", -0.75, -0.25, -1.75, -0.5); arm(T, "r", -0.75 + sh, -0.25, -1.75, -0.5);
    put(B, "l", -0.13, 1.17, 0.17, 0.1, 0.2, 1, -1, 0.25, 0, "plant"); put(B, "r", 0.13, 1.10, 0.20, -0.1, 0.2, 1, 1, 0.25, 0, "plant");
    return UPPER;
  };

  /* ============================================================
     THE PASS. After every hold in the game has posed its bodies
     (verbs.js, order 91) and before what they let go of fades.
     ============================================================ */
  const live = [];
  function play(n, name) {
    if (!n || !n.char || !POSES[name]) return null;
    const B = rec(n);
    if (B.name !== name) { B.name = name; B.fn = POSES[name]; B.late = LATE[name] || null; B.rate = RATE[name] || 15; B.fist = false; B.p = {}; B.root.on = false; }
    if (!B.live) { B.live = true; B.t = Math.random() * 10; live.push(B); }
    return B;
  }
  function stop(n) { const B = n && n._lp; if (B) { B.name = null; B.fn = null; B.late = null; } }
  function unroot(B) {
    const m = B.n.char && B.n.char.model, a = B.app;
    if (m) { m.position.x -= a.x; m.position.y -= a.y; m.position.z -= a.z; m.rotation.x -= a.rx; }
    a.x = a.y = a.z = a.rx = 0;
  }
  function letGo(B) {
    const ch = B.n.char;
    if (CBZ.charArmTo && ch) for (const s of ["l", "r"]) if (B.hands[s].w > 0) { B.hands[s].w = 0; CBZ.charArmTo.contactRelease(ch, s); }
    if (B.phoned) { B.phoned = false; if (CBZ.human && CBZ.human.phoneHold) CBZ.human.phoneHold.release(ch, "l"); }
    if (B.fisted) { B.fisted = false; if (ch.setHandPose) { ch.setHandPose("l", "relaxed"); ch.setHandPose("r", "relaxed"); } }
  }
  function drop(n) {
    const B = n && n._lp;
    if (!B || !B.live) return;
    B.name = null; B.fn = null; B.live = false;
    unroot(B); letGo(B); B.cur.w = 0; if (n.char) n.char._sKeepLegs = false;
    if (VP()) VP().kill(n.char);
    const i = live.indexOf(B); if (i >= 0) live.splice(i, 1);
  }
  function row(ch, T, B) {
    B.root.on = false; B.hands.l.on = false; B.hands.r.on = false; B.psi[0] = B.psi[1] = null; B.phone = 0;
    if (!B.fn) return 0;
    T[DROP] = 0;
    return B.fn(ch, T, B.p, B);
  }
  function rootStep(B, ch, dt) {
    const R = B.root, c = B.cur, H = hipH(ch), m = ch.model, a = B.app;
    if (!m) return;
    const tw = B.fn && R.on ? 1 : 0;
    if (tw && c.w < 0.01) { c.y = H; c.z = 0; c.rx = 0; c.x = 0; }
    c.w = tw ? 1 : Math.max(0, c.w - dt * 4);
    const k = 1 - Math.exp(-B.rootRate * dt * (tw ? 2.2 : 1));
    c.y += ((tw ? R.y : H) - c.y) * k; c.z += ((tw ? R.z : 0) - c.z) * k; c.rx += ((tw ? R.rx : 0) - c.rx) * k; c.x += ((tw ? R.x : 0) - c.x) * k;
    const w = c.w, x = c.x * w, y = (c.y - H * Math.cos(c.rx)) * w, z = (c.z - H * Math.sin(c.rx)) * w, rx = c.rx * w;
    m.position.x += x - a.x; m.position.y += y - a.y; m.position.z += z - a.z; m.rotation.x += rx - a.rx;
    a.x = x; a.y = y; a.z = z; a.rx = rx;
  }
  function feet(B, ch) {
    const w = B.cur.w;
    if (w < 0.02) return;
    for (let i = 0; i < 2; i++) {
      const psi = B.psi[i]; if (psi == null) continue;
      const leg = i ? ch.parts.rl : ch.parts.ll, ft = leg.userData.foot, low = leg.userData.low;
      if (!ft) continue;
      const s = leg.rotation.x + (low ? low.rotation.x : 0), fl = ft.userData.flex || [-0.6, 0.7];
      let a = psi === "toe" ? 0 : -B.app.rx - s + psi;
      a = a < fl[0] ? fl[0] : a > fl[1] ? fl[1] : a;
      ft.rotation.x = a; ft.rotation.y = 0; ft.rotation.z = Math.max(-0.2, Math.min(0.2, -leg.rotation.z));
    }
  }
  const HANDS = ["l", "r"], _ph = { arm: "l", k: 1 };
  function hands(B, ch, dt) {
    const A = CBZ.charArmTo;
    if (!A || !A.plant) return;
    for (let i = 0; i < 2; i++) {
      const s = HANDS[i], h = B.hands[s], want = B.fn && h.on ? h.k : 0;
      const was = h.w;
      h.w = want > h.w ? Math.min(want, h.w + dt * 7) : Math.max(want, h.w - dt * 6);
      if (h.w > 0.001) {
        const r = A.plant(ch, h.p, s, h.n, h.a, sm(h.w), h.pose);
        h.err = r == null ? 9 : r;
      } else if (was > 0.001) A.contactRelease(ch, s);
    }
    const PH = CBZ.human && CBZ.human.phoneHold;
    if (B.phone && PH) { _ph.k = B.phone; PH(ch, "ear", _ph); B.phoned = true; }
    else if (B.phoned && PH) { PH.release(ch, "l"); B.phoned = false; }
    if (B.fist && !B.fisted && ch.setHandPose) { B.fisted = true; ch.setHandPose("l", "fist"); ch.setHandPose("r", "fist"); }
  }
  function ride(dt) {
    const vp = VP();
    for (let i = live.length - 1; i >= 0; i--) {
      const B = live[i], n = B.n, ch = n.char;
      if (!ch || n.dead || n.ko > 0 || (ch.fall && ch.fall.on)) { drop(n); continue; }
      B.t += dt;
      if (!n.group.visible) continue;                         // the act goes on; nobody can see the body
      if (B.fn) {
        ch._sKeepLegs = B.root.on;                            // (entities/gait.js plants nobody's feet for him now)
        rootStep(B, ch, dt);                                  // (before the legs are solved: the pose reads where the hips are)
        vp.set(ch, "life", B, B.rate);
        vp.write(ch, dt);
        feet(B, ch);
        ch.group.updateWorldMatrix(true, false);
        if (B.late) B.late(ch, B.p, B);
        hands(B, ch, dt);
        if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
        if (B.after) B.after(B, ch, dt);
        continue;
      }
      // letting go
      ch._sKeepLegs = false;
      rootStep(B, ch, dt); hands(B, ch, dt);
      if (B.cur.w <= 0.001 && B.hands.l.w <= 0.001 && B.hands.r.w <= 0.001) { B.live = false; unroot(B); letGo(B); live.splice(i, 1); }
    }
  }
  function install() {
    const vp = VP();
    if (!vp || vp.POSES.life) return;
    vp.POSES.life = row;
    vp.riders.push(ride);
  }
  install();

  const _gq = new THREE.Vector3();
  CBZ.lifePose = {
    POSES: POSES, play: play, stop: stop, drop: drop, install: install, ride: ride, live: live,
    on: function (n) { return n && n._lp && n._lp.live ? n._lp.name : null; },
    rec: rec, world: world, dir: dir, hipH: hipH, shoulderH: shoulderH, mouth: mouth, TRAY: TRAY, PRESS: PRESS,
    hold: function (n, side, out) { out = out || _gq; return CBZ.charGripAt && CBZ.charGripAt(n.char, side, out) ? out : null; },
    clear: function () { for (let i = live.length - 1; i >= 0; i--) drop(live[i].n); },
  };
})();
