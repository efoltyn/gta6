/* ============================================================
   world/isles_moves.js — HOW A HARBOR MOVES ITS BODY: the work of a boat
   and a quay that is not lifting a crate (that is isles_goods.js) and not
   driving a nail (isles_life.js).

     CBZ.islesMoves.over(p, o)   out of a boat and up onto the quay, or back
                                 down into her: a foot on her rail, both
                                 palms on the stone, a knee up, over it, and
                                 a step down behind it. A generator, stepped
                                 by whoever steps him.
     .into(p, parent, spot, s)   he settles where he is to stand or sit in
                                 her, from where he is (no jump)
     .drink(ch, on)              a bottle in his right hand, and what is in it
     .haul(ch, H)                a line up out of the water, hand over hand
     .hold(ch, H)                his two hands at two points, his back to suit

   Every foot is a point in the world that stays where it was put until it is
   lifted, every hand is on the thing it is said to hold; the hips go between.
   The feet are solved by the ladder's own leg solver (CBZ.climb.legTo), the
   hands by the arm contact solver (CBZ.charArmTo.plant).
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.islesGoods || !CBZ.charPoses) return;
  const THREE = window.THREE, G = CBZ.islesGoods, POSES = CBZ.charPoses, ease = G.ease, wrap = G.wrap, PI = Math.PI;
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3(), _f = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Matrix4(), _e = new THREE.Euler(), _up = new THREE.Vector3(0, 1, 0);

  // a value drawn through [time, value] keys, eased from each to the next
  function key(K, t) {
    if (t <= K[0][0]) return K[0][1];
    for (let i = 1; i < K.length; i++) if (t <= K[i][0]) { const a = K[i - 1], b = K[i]; return a[1] + (b[1] - a[1]) * ease((t - a[0]) / (b[0] - a[0])); }
    return K[K.length - 1][1];
  }
  function sideOf(ch, part) { const p = ch.parts && ch.parts[part]; return p && p.position.x >= 0 ? 1 : -1; }
  function legTo(ch, leg, at, w) { if (CBZ.climb && CBZ.climb.legTo) CBZ.climb.legTo(ch, leg, at, w); }
  function plant(ch, at, arm, n, along, w, how) { const A = CBZ.charArmTo; if (A && A.plant && w > 0.01) A.plant(ch, at, arm, n, along, w, how); }
  function letHands(ch) { const A = CBZ.charArmTo; if (ch && A && A.contactRelease) A.contactRelease(ch, "both"); }
  function worldYaw(o) { o.updateWorldMatrix(true, false); _e.setFromRotationMatrix(o.matrixWorld, "YXZ"); return _e.y; }

  /* ======================================================================
     OVER THE EDGE. `off` is metres out from the quay's face (+ = the water),
     heights are one of four floors: her deck (0), her rail (1), the coping
     (2), the quay behind it (3). Written once, going up; the way down is the
     same body with the clock run back, which is how it is done: his face to
     the stone and a foot feeling for the rail behind him.
     ====================================================================== */
  const T = 2.95, ANKLE = 0.085, COPE = 0.22;
  // r: where the rail is, s: where he starts from
  const OFF = function (r, s) { return [[0, s], [0.50, r + 0.42], [0.74, r + 0.36], [1.16, r + 0.02], [1.40, r - 0.04], [1.76, 0.20], [2.14, -0.40], [2.42, -0.64], [T, -1.35]]; };      // (his hips are over the stone before they are past its edge)
  const LEVEL = [[0.62, 0], [1.16, 1], [1.38, 1], [1.86, 2], [2.42, 2], [2.86, 3]];
  const BOB = [[0, 0], [0.5, -0.07], [0.76, -0.13], [1.14, -0.03], [1.38, -0.12], [1.74, -0.12], [2.02, -0.26], [2.36, -0.06], [2.62, -0.07], [T, 0]];
  const LEAN = [[0, 0], [0.48, 0.34], [0.80, 0.52], [1.16, 0.56], [1.46, 0.86], [1.94, 0.60], [2.40, 0.12], [T, 0]];
  const HANDS = [[0.20, 0], [0.55, 1], [1.80, 1], [2.08, 0]];
  // each foot: [from, to, off, level] (off: a number, or metres from the rail as a one-element list)
  const FOOT = { ll: [[0.05, 0.32, [0.44], 0], [0.94, 1.48, -0.26, 2], [2.14, 2.54, -1.28, 3]], rl: [[0.28, 0.64, [0.0], 1], [1.52, 2.12, -0.56, 2], [2.46, 2.90, -1.38, 3]] };
  function footAt(list, t, r, s, F, out) {
    let off = s, lv = 0, y = F[0];
    for (const m of list) {
      const o = m[2].length ? r + m[2][0] : m[2], y1 = F[m[3]];
      if (t >= m[1]) { off = o; lv = m[3]; y = y1; continue; }
      if (t <= m[0]) break;
      const q = (t - m[0]) / (m[1] - m[0]), up = y1 > y;
      // up before across, and across before down: the toe clears the edge it goes over
      const v = up ? ease(q * 1.55) : ease((q - 0.35) / 0.65), h = up ? ease((q - 0.38) / 0.62) : ease(q * 1.3);
      out.y = y + (y1 - y) * v + 0.09 * Math.sin(PI * clamp(q, 0, 1)) + ANKLE; out.off = off + (o - off) * h; return out;
    }
    out.y = y + ANKLE; out.off = off; return out;
  }
  function floorOf(F, v) { const i = Math.min(2, Math.floor(v)); return F[i] + (F[i + 1] - F[i]) * (v - i); }

  if (!POSES.isleOver) {
    G.whole("isleOver", function (ch, dt) {
      const M = ch._over; if (!M || !ch.body) return;
      G.trunk(ch, dt, M.bob, M.lean, 0, M.nod, 0); ch._gOn = 0;                     // (the feet are his own business, not the walk's)
      legTo(ch, "ll", M.ll, 1); legTo(ch, "rl", M.rl, 1);
      if (M.w > 0.01) {
        _n.set(0, 1, 0); _f.set(Math.sin(M.yaw), 0, Math.cos(M.yaw));
        plant(ch, M.l, "l", _n, _f, M.w, "plant"); plant(ch, M.r, "r", _n, _f, M.w, "plant"); ch._ikPose = "isleOver";
      }
    });
  }
  /* o: { boat, rail (her half beam), deck (its height in her frame), gunwale,
          x, edge, top, grp, root, up, lx, lz, yaw } — the quay runs along x,
     its face is at z = edge, its top at `top`, the water is on the +z side. */
  function* over(p, o) {
    const q = p.ped, ch = q && q.char; if (!ch || !CBZ.npcLife) return false;
    const down = !o.up, spot = new THREE.Group(), M = { bob: 0, lean: 0, nod: 0, w: 0, yaw: PI, ll: new THREE.Vector3(), rl: new THREE.Vector3(), l: new THREE.Vector3(), r: new THREE.Vector3() }, ft = { y: 0, off: 0 }, F = [0, 0, o.top + COPE, o.top];
    const at = q.group.getWorldPosition(new THREE.Vector3()), yaw0 = worldYaw(q.group), x0 = at.x;
    spot.position.set(o.x, o.top, o.edge); spot.userData.dynamic = true; o.grp.add(spot); spot.updateMatrixWorld(true);
    q.moveOrder = null; q._noTurn = true;
    CBZ.npcLife.attach(q, spot, { x: at.x - o.x, y: at.y - o.top, z: at.z - o.edge, yaw: yaw0, pose: "stand", state: "idle" });
    const mine = q._npcAttached; let done = false;
    const sL = sideOf(ch, "ll"), sR = -sL, aL = sideOf(ch, "la"), aR = -aL;
    ch._over = M; ch.pose = "isleOver";
    try {
      for (let c = 0; c < T;) {
        c = Math.min(T, c + (yield)); if (q._npcAttached !== mine) return false;
        const t = down ? T - c : c, b = o.boat; b.updateWorldMatrix(true, false);
        // her end of it, wherever the swell has her now
        F[0] = _a.set(0, o.deck, 0).applyMatrix4(b.matrixWorld).y; F[1] = _a.set(0, o.gunwale, 0).applyMatrix4(b.matrixWorld).y;
        const r = b.getWorldPosition(_b).z - o.rail - o.edge; let s, xs;
        if (down) { _a.set(o.lx, o.deck, o.lz).applyMatrix4(b.matrixWorld); s = _a.z - o.edge; xs = _a.x; } else { s = at.z - o.edge; xs = x0; }
        const kx = ease(t / 0.6), x = xs + (o.x - xs) * kx, off = key(OFF(r, s), t), y = floorOf(F, key(LEVEL, t)), yaw = wrap((down ? o.yaw || 0 : yaw0) + wrap(PI - (down ? o.yaw || 0 : yaw0)) * ease(t / 0.46));
        const start = down ? 0 : (1 - ease(c / 0.25)) * (at.y - F[0]);                    // (he began where he stood, not where the deck is)
        const A = mine.anchor; A.x = x - o.x; A.y = y + start - o.top; A.z = off; A.yaw = yaw;
        const cx = Math.cos(yaw), sz = Math.sin(yaw);
        footAt(FOOT.ll, t, r, s, F, ft); M.ll.set(x + cx * 0.11 * sL, ft.y, o.edge + ft.off - sz * 0.11 * sL);
        footAt(FOOT.rl, t, r, s, F, ft); M.rl.set(x + cx * 0.11 * sR, ft.y, o.edge + ft.off - sz * 0.11 * sR);
        M.yaw = yaw; M.bob = key(BOB, t); M.lean = key(LEAN, t); M.nod = 0.18 * key(HANDS, t); M.w = key(HANDS, t);
        M.l.set(o.x - 0.23 * aL, o.top + COPE + 0.012, o.edge - 0.06); M.r.set(o.x - 0.23 * aR, o.top + COPE + 0.012, o.edge - 0.06);
      }
      done = true;
    } finally {
      if (ch._over === M) ch._over = null; if (ch.pose === "isleOver") ch.pose = null; letHands(ch);
      if (q._npcAttached === mine && (!down || !done)) { CBZ.npcLife.detach(q, { parent: o.root, state: "idle" }); stand(q, done ? o.top : null); }
      q._noTurn = false; q._perch = q._npcAttached === mine ? spot : null; if (!q._perch && spot.parent) spot.parent.remove(spot);
    }
    return done;
  }
  // on his own feet again: a deck tips a body, the quay does not
  function stand(q, y) { if (!q || !q.group) return; if (q.char) q.char._deck = false; q.group.rotation.x = q.group.rotation.z = 0; q.group.rotation.order = "XYZ"; if (y != null) q.pos.y = y; }

  /* He is there already; what he does next is hers: he keeps his place in the
     world on the first frame and goes to his own in the time it takes. */
  function* into(p, parent, spot, secs) {
    const q = p.ped; if (!q || !CBZ.npcLife) return false;
    q.group.getWorldPosition(_a); const yw = worldYaw(q.group); parent.updateWorldMatrix(true, false); parent.worldToLocal(_a);
    const yp = worldYaw(parent), x = _a.x, y = _a.y, z = _a.z, y0 = wrap(yw - yp), old = q._perch; q._perch = null;
    q.moveOrder = null; q._noTurn = spot.pose !== "stand";
    CBZ.npcLife.attach(q, parent, Object.assign({}, spot, { x: x, y: y, z: z, yaw: y0 })); if (old && old.parent) old.parent.remove(old);
    const R = q._npcAttached, dy = wrap((spot.yaw || 0) - y0), T2 = secs || 0.5; if (q.char) q.char._deck = spot.pose === "stand";
    for (let t = 0; t < T2;) { t = Math.min(T2, t + (yield)); if (q._npcAttached !== R) return false; const u = ease(t / T2), A = R.anchor; A.x = x + (spot.x - x) * u; A.y = y + (spot.y - y) * u; A.z = z + (spot.z - z) * u; A.yaw = y0 + dy * u; }
    return true;
  }

  /* Up off a seat: the weight goes forward over the feet, he straightens a
     step in front of it, and he is on the ground again. */
  function* rise(p, d, root) {
    const q = p.ped, R = q && q._npcAttached; if (!R) return false; const A = R.anchor, x0 = A.x || 0, z0 = A.z || 0, fx = Math.sin(A.yaw || 0), fz = Math.cos(A.yaw || 0);
    if (q.char) q.char.sitPose = null; letHands(q.char); A.pose = "stand"; A.state = "idle";
    for (let t = 0; t < 0.55;) { t = Math.min(0.55, t + (yield)); if (q._npcAttached !== R) return false; const u = ease(t / 0.55); A.x = x0 + fx * d * u; A.z = z0 + fz * d * u; A.walkSpeed = 0; }
    CBZ.npcLife.detach(q, { parent: root, state: "idle" }); stand(q); q._noTurn = false; return true;
  }
  /* A step or two inside a boat: he turns to where he is going, walks it, and
     turns to what he came for. Nothing carries him: his legs do. */
  function* shift(p, x, z, yaw, v) {
    const q = p.ped, R = q && q._npcAttached; if (!R) return false; const A = R.anchor;
    const turn = function* (to) { let d = wrap(to - A.yaw); while (Math.abs(d) > 0.03) { const s = clamp(d, -5.2 * _dt, 5.2 * _dt); A.yaw = wrap(A.yaw + s); d = wrap(to - A.yaw); A.walkSpeed = 0.35; _dt = yield; if (q._npcAttached !== R) return; } A.walkSpeed = 0; };
    let _dt = 0.016; const dx = x - A.x, dz = z - A.z, d = Math.hypot(dx, dz);
    if (d > 0.30) yield* turn(Math.atan2(dx, dz));
    const x0 = A.x, z0 = A.z; v = v || 0.9; for (let s = 0; s < d;) { s = Math.min(d, s + v * (yield)); if (q._npcAttached !== R) return false; A.x = x0 + dx * s / d; A.z = z0 + dz * s / d; A.walkSpeed = v; } A.walkSpeed = 0;
    if (yaw != null) yield* turn(yaw); return q._npcAttached === R;
  }

  /* ======================================================================
     A BOTTLE. It hangs at his belt in his right hand, comes up now and then,
     he tips his head back to it, and it goes down again a little emptier.
     ====================================================================== */
  let bottleG = null;
  function bottle() { if (!bottleG) bottleG = G.merge([G.cyl(0.033, 0.034, 0.145, 9, 0x5a3216, 0, 0, 0), G.cyl(0.013, 0.030, 0.045, 9, 0x5a3216, 0, 0.095, 0), G.cyl(0.0125, 0.0125, 0.055, 8, 0x5a3216, 0, 0.143, 0), G.cyl(0.0345, 0.0345, 0.06, 9, 0xd9cda8, 0, -0.005, 0)]); const m = new THREE.Mesh(bottleG, G.material()); m.castShadow = true; m.userData.dynamic = true; m.name = "isle-bottle"; return m; }
  if (!POSES.isleDrink) {
    G.whole("isleDrink", function (ch, dt) {
      const D = ch._drink; if (!D || !ch.body) return; D.t += dt; const c = (D.t % D.every), gr = ch.group;
      const u = c < D.every - 3.4 ? 0 : key([[0, 0], [0.85, 1], [2.05, 1], [2.9, 0]], c - (D.every - 3.4)), tip = c < D.every - 3.4 ? 0 : key([[0.7, 0], [1.1, 1], [1.95, 1], [2.2, 0]], c - (D.every - 3.4));
      gr.updateWorldMatrix(true, false); const yaw = worldYaw(gr), fx = Math.sin(yaw), fz = Math.cos(yaw), s = sideOf(ch, "ra"), rx = Math.cos(yaw) * s, rz = -Math.sin(yaw) * s;
      if (ch.neck) { ch.neck.rotation.x += (-0.30 * tip - ch.neck.rotation.x) * (1 - Math.exp(-9 * dt)); ch.neck.updateWorldMatrix(true, false); _b.setFromMatrixPosition(ch.neck.matrixWorld); } else _b.set(gr.position.x, gr.position.y + 1.42, gr.position.z);
      // the mouth of it at his mouth; the rest of it up and away from his face
      _d.set(-fx * (0.35 + 0.5 * tip), 0.85 - 1.25 * tip, -fz * (0.35 + 0.5 * tip)).normalize();                     // base -> neck, at his lips
      _c.set(_b.x + fx * 0.175, _b.y + 0.115, _b.z + fz * 0.175).addScaledVector(_d, -0.17);
      _a.set(0.20 * s, 0.98, 0.24).applyMatrix4(gr.matrixWorld);
      _a.lerp(_c, u); _a.x += (rx * 0.06 + fx * 0.05) * Math.sin(PI * u); _a.z += (rz * 0.06 + fz * 0.05) * Math.sin(PI * u);
      _n.set(0, 1, 0).lerp(_d, u).normalize();
      if (D.m) { const root = D.root; if (D.m.parent !== root) root.add(D.m); D.m.visible = true; D.m.position.copy(_a); D.m.quaternion.setFromUnitVectors(_up, _n); }
      _f.set(fx, 0, fz).addScaledVector(_n, -(fx * _n.x + fz * _n.z)).normalize(); _c.set(rx, 0, rz).addScaledVector(_n, -(rx * _n.x + rz * _n.z)).normalize();
      _a.addScaledVector(_c, 0.034).addScaledVector(_n, -0.02);
      plant(ch, _a, "r", _c, _f, 1 - Math.exp(-14 * dt), "grip"); ch._ikPose = "isleDrink"; D.posed = CBZ.now || 0;
      const P = ch.parts, J = ch.low || {}, k = 1 - Math.exp(-7 * dt); if (P && P.la) { P.la.rotation.x += (0.03 - P.la.rotation.x) * k; P.la.rotation.z += (0.09 * -s - P.la.rotation.z) * k; if (J.la) J.la.rotation.x += (-0.22 - J.la.rotation.x) * k; }
    });
  }
  function drink(ch, root, every) {
    if (!ch) return;
    if (!root) { const D = ch._drink; if (D && D.m && D.m.parent) D.m.parent.remove(D.m); ch._drink = null; if (ch.pose === "isleDrink") { ch.pose = null; letHands(ch); } return; }
    if (!ch._drink) ch._drink = { t: (every || 9) * 0.4, every: every || 9, m: bottle(), root: root };
    ch.pose = "isleDrink";
  }

  /* ======================================================================
     A LINE, HAND OVER HAND. H = { rail: where it comes over her side, out:
     unit, away from him over the water, s: cycles pulled, w: how far he is
     into it, yaw }. One hand takes hold as far out as he can reach while the
     other finishes at his hip; his back does the pulling, twice a cycle.
     ====================================================================== */
  const NEAR = 0.52;                 // the share of a hand's round in which it holds the line
  function handOn(ch, H, arm, c, gr) {
    const s = sideOf(ch, arm === "r" ? "ra" : "la"), hold = c < NEAR, u = hold ? c / NEAR : 1 - (c - NEAR) / (1 - NEAR), e = hold ? u * u * (3 - 2 * u) : ease(u);
    _a.copy(H.rail).addScaledVector(H.out, 0.26).addScaledVector(_up, 0.05);                                         // as far as he reaches
    _b.set(0.10 * s, 1.0, 0.26).applyMatrix4(gr.matrixWorld);                                                        // his hip
    _d.copy(_b).sub(_a).normalize(); _a.lerp(_b, e); const rx = Math.cos(H.yaw) * s, rz = -Math.sin(H.yaw) * s;
    if (!hold) { const l = Math.sin(PI * (c - NEAR) / (1 - NEAR)); _a.x += rx * 0.07 * l; _a.z += rz * 0.07 * l; _a.y += 0.06 * l; }
    _n.set(rx, 0.25, rz); _n.addScaledVector(_d, -_n.dot(_d)).normalize(); _f.crossVectors(_d, _n); if (_f.y < 0) _f.negate();
    _a.addScaledVector(_n, 0.018); plant(ch, _a, arm, _n, _f, H.w * (hold ? 1 : 0.92), "grip"); (arm === "r" ? H.r : H.l).copy(_a);
  }
  if (!POSES.isleHaul) {
    G.whole("isleHaul", function (ch, dt) {
      const H = ch._haul; if (!H || !ch.body) return; const c = ((H.s % 1) + 1) % 1, pull = Math.cos(4 * PI * c), w = H.w;
      const bob = (-0.12 - 0.05 * pull) * w, lean = (0.36 + 0.17 * pull) * w, tw = 0.20 * Math.cos(2 * PI * c) * w * sideOf(ch, "la");
      G.trunk(ch, dt, bob, lean, tw, 0.24 * w, 15); handOn(ch, H, "r", c, ch.group); handOn(ch, H, "l", (c + 0.5) % 1, ch.group); ch._ikPose = "isleHaul"; H.posed = 1;
    }, true);
  }
  function haul(ch, H) { if (!ch) return; if (!H) { ch._haul = null; if (ch.pose === "isleHaul") { ch.pose = null; letHands(ch); } return; } H.r = H.r || new THREE.Vector3(); H.l = H.l || new THREE.Vector3(); ch._haul = H; ch.pose = "isleHaul"; }

  /* ======================================================================
     HANDS HERE AND HERE. H = { on: whose frame the points are in (a deck
     that moves under him), bob, lean, yaw, nod, rate, l, r: { p, n, f, w, how } }
     ====================================================================== */
  function handTo(ch, H, arm) {
    const h = H[arm]; if (!h || !(h.w > 0.01)) return; const o = H.on;
    _a.copy(h.p); _n.copy(h.n || _up); _f.copy(h.f || _up); if (o) { _a.applyMatrix4(o.matrixWorld); _n.transformDirection(o.matrixWorld); _f.transformDirection(o.matrixWorld); }
    _f.addScaledVector(_n, -_f.dot(_n)); if (_f.lengthSq() < 1e-4) _f.set(Math.sin(H.face || 0), 0, Math.cos(H.face || 0)); _f.normalize();
    plant(ch, _a, arm, _n, _f, h.w, h.how || "plant");
  }
  if (!POSES.isleHands) G.whole("isleHands", function (ch, dt) {
    const H = ch._hands; if (!H || !ch.body) return; if (H.on) H.on.updateWorldMatrix(true, false);
    G.trunk(ch, dt, H.bob || 0, H.lean || 0, H.yaw || 0, H.nod || 0, H.rate || 14); handTo(ch, H, "l"); handTo(ch, H, "r"); ch._ikPose = "isleHands"; H.posed = 1;
  }, true);
  function hold(ch, H) { if (!ch) return; if (!H) { ch._hands = null; if (ch.pose === "isleHands") { ch.pose = null; letHands(ch); } return; } ch._hands = H; ch.pose = "isleHands"; }

  CBZ.islesMoves = { over: over, into: into, rise: rise, shift: shift, stand: stand, drink: drink, haul: haul, hold: hold, hands: letHands, key: key, yaw: worldYaw, side: sideOf, T: T };
})();
