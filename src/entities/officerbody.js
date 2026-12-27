/* ============================================================
   entities/officerbody.js — WHAT AN OFFICER DOES WITH HIS HANDS.

   Everything a prison officer does that is not walking, hitting or cuffing:
   the hand to the shoulder mic, the clipboard and the pen, the keys in a
   lock, the can of pepper spray, a mattress lifted by its edge, a shelf gone
   through, a riot shield held in front, a mug of coffee. And the one thing
   that happens to somebody else: both hands over burning eyes.

   Each is an ACT laid over whatever the body is already doing (standing,
   walking, crouched), after every animChar caller and before the draw. The
   hands are SOLVED onto the thing (CBZ.charArmTo.plant), never waved near
   it: they leave from where they were, travel, land, and let go. Props are
   shared geometry, pooled, and hang on the hand that holds them or on the
   body that carries them.

     CBZ.officerBody.start(actor, act, opts) -> session | null
     CBZ.officerBody.stop(actor, act?)        he lets go (eases out)
     CBZ.officerBody.on(actor, act)           the running session, or null
     CBZ.officerBody.clear(actor?)            at once, no easing (a new run)

   ACTS (opts)
     mic     {secs, onKey}            hand to the shoulder mic
     board   {mode, secs}             clipboard + pen: s.mode "carry" | "write" |
                                      "read", s.tick() puts one mark on the sheet
     clicker {}                       the thumb counter used in the dark: s.tick()
     torch   {at:Vector3}             the torch held up at what he looks at
     hands   {l, r, lean, nod, secs}  l / r = fn(out, s) -> false | writes
                                      out.p out.n out.f, out.pose
     oc      {at:fn(Vector3), secs, onSpray, onDone}   pepper spray, from the belt
     burning {secs}                   whoever took it in the face
     keys    {x,y,z, nx,nz, onTurn}   the ring off the belt, a key in a lock
     mug     {}                       a mug of coffee: he drinks as he stands
     log     {x,y,z, secs}            pen to the page of a book on a desk
     shield  {}                       riot shield on the left arm: s.tap(); s.brace,
                                      s.low (carried), s.kick 1..0 (into somebody)
     show    {item, secs}             a thing held up between him and another man
     pass    {gives | takes, meet:{x,z}}   hand to hand, low, at the belt: start
                                      one on each of them in the same breath
   Any act may carry opts.keep(actor): the frame it is false he lets go; and
   opts.onEnd(actor, whole): once, when his hands are his own again.

   ANYBODY can be the actor: an officer, an inmate, CBZ.player. In first person
   the same solved hands, and whatever is in them, are carried onto the two in
   front of the lens (fpHands, at the end): an act is written once.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  const V3 = THREE.Vector3;
  const _p = new V3(), _n = new V3(), _f = new V3(), _a = new V3(), _b = new V3(), _c = new V3(), _s = new V3();
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  const ease = (cur, to, rate, dt) => cur + (to - cur) * (1 - Math.exp(-rate * dt));
  const live = [];
  const posOf = (a) => (a === CBZ.player ? a.pos : a.group ? a.group.position : a.pos);
  const at = (a, name, o) => { if (CBZ.worldSfx) { const p = posOf(a); CBZ.worldSfx(name, p.x, p.z, o); } };

  // ---- the rig's own measures ----------------------------------------------
  // rig units per metre
  function upm(ch) {
    const sc = ch.group && ch.group.scale ? ch.group.scale.x : 0.7;
    return 1 / (sc || 0.7);
  }
  const TS = (ch) => ch.torsoShape || null;
  function shoulderY(ch) { const S = TS(ch); if (S) return S.shoulderY; const P = ch.profile || {}; return (ch.hipY || 0.95) + (P.torsoH || 0.95) - 0.06; }
  function frontZ(ch, x, y) { return ch.torsoFrontZ ? ch.torsoFrontZ(x, y) : ((ch.profile && ch.profile.torsoD) || 0.5) / 2; }
  // a point / a direction in the body's frame, to the world
  function bp(ch, x, y, z, out) { return ch.body.localToWorld(out.set(x, y, z)); }
  function bd(ch, x, y, z, out) { ch.body.getWorldQuaternion(_q); return out.set(x, y, z).normalize().applyQuaternion(_q); }
  // a point on the belt, `deg` round the waist from the front (+ = his left)
  function beltPt(ch, deg, drop, off, out) {
    const m = upm(ch), S = TS(ch), th = deg * Math.PI / 180, sn = Math.sin(th), cs = Math.cos(th);
    let y = (ch.hipY || 0.95) + 0.05, r = 0.30;
    if (S && S.pel) {
      y = S.pTop - 0.03 * m;
      const R = S.pel(Math.min(y, S.pTop)), zz = cs >= 0 ? R.zf : R.zb;
      r = Math.pow(Math.pow(Math.abs(sn) / R.a, R.n) + Math.pow(Math.abs(cs) / zz, R.n), -1 / R.n);
    }
    r += (off || 0.03) * m;
    return bp(ch, sn * r, y - (drop || 0) * m, cs * r, out);
  }
  function capOf(ch, arm) {
    const part = ch.parts && (arm === "l" ? ch.parts.la : ch.parts.ra), c = part && part.userData && part.userData.cap;
    return c && c.userData && c.userData.fit ? c : null;
  }

  // ---- shared looks -----------------------------------------------------------
  const MATS = {};
  function mat(name, o) {
    if (MATS[name]) return MATS[name];
    const m = MATS[name] = new THREE.MeshLambertMaterial(o); m._shared = true; m.name = "officer-" + name; return m;
  }
  const GEOS = {};
  function geo(name, build) { if (!GEOS[name]) { GEOS[name] = build(); GEOS[name]._shared = true; } return GEOS[name]; }
  // several coloured boxes / cylinders as one geometry
  function merged(parts) {
    const U = THREE.BufferGeometryUtils || CBZ.BGU, out = [];
    for (const q of parts) {
      const g = q[0].index ? q[0].toNonIndexed() : q[0]; if (g.attributes.uv) g.deleteAttribute("uv");
      const n = g.attributes.position.count, C = new Float32Array(n * 3), c = new THREE.Color(q[1]);
      for (let i = 0; i < n; i++) { C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; }
      g.setAttribute("color", new THREE.BufferAttribute(C, 3)); out.push(g);
    }
    const f = U && (U.mergeGeometries || U.mergeBufferGeometries);
    return f ? f.call(U, out) : out[0];
  }
  const vc = () => mat("vc", { vertexColors: true });
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x || 0, y || 0, z || 0);
  const cyl = (r, h, x, y, z, seg, r2) => new THREE.CylinderGeometry(r2 == null ? r : r2, r, h, seg || 10).translate(x || 0, y || 0, z || 0);

  /* THE PROPS, all in metres. In a hand: +y is up along the thumb, +z the way
     the knuckles point. The clipboard and the shield ride the body: +y their
     top, +z the face you would read. */
  const BOARD = { w: 0.23, h: 0.32 };
  function sheet(ctx) {
    ctx.fillStyle = "#f3f0e6"; ctx.fillRect(0, 0, 96, 128);
    ctx.fillStyle = "#2b2f36"; ctx.fillRect(8, 7, 44, 5); ctx.fillRect(8, 15, 28, 2);
    ctx.strokeStyle = "#a9a79c"; ctx.lineWidth = 1;
    for (let r = 0; r < 13; r++) { ctx.beginPath(); ctx.moveTo(8, 25.5 + r * 8); ctx.lineTo(88, 25.5 + r * 8); ctx.stroke(); }
    for (const x of [8.5, 26.5, 48.5, 68.5, 88.5]) { ctx.beginPath(); ctx.moveTo(x, 25.5); ctx.lineTo(x, 121.5); ctx.stroke(); }
    ctx.fillStyle = "#5b5f66"; for (let r = 0; r < 12; r++) ctx.fillRect(12, 29 + r * 8, 9, 2);
  }
  const BUILD = {
    board: function () {
      const root = new THREE.Group();
      const back = new THREE.Mesh(geo("board", () => merged([
        [box(BOARD.w, BOARD.h, 0.004), 0x6b4a2c], [box(0.09, 0.022, 0.014, 0, BOARD.h / 2 - 0.012, 0.008), 0xb9bec6],
        [box(0.03, 0.03, 0.006, 0, BOARD.h / 2 + 0.006, 0.010), 0x9aa1aa]])), vc());
      const cv = document.createElement("canvas"); cv.width = 96; cv.height = 128;
      const ctx = cv.getContext("2d"); sheet(ctx);
      const tx = new THREE.CanvasTexture(cv); tx.anisotropy = 2;
      const page = new THREE.Mesh(geo("page", () => new THREE.PlaneGeometry(0.205, 0.275).translate(0, -0.012, 0.0035)), new THREE.MeshLambertMaterial({ map: tx }));
      root.add(back, page); root.userData = { ctx: ctx, tx: tx, marks: 0 };
      return root;
    },
    pen: () => new THREE.Mesh(geo("pen", () => merged([[cyl(0.0042, 0.125, 0, 0.0625 + 0.012, 0, 8), 0x1c2f63], [cyl(0.0005, 0.013, 0, 0.0065, 0, 8, 0.0040), 0xb7bcc4], [box(0.002, 0.04, 0.003, 0, 0.115, 0.0052), 0xb7bcc4]])), vc()),
    clicker: () => new THREE.Mesh(geo("clicker", () => merged([[new THREE.CylinderGeometry(0.021, 0.021, 0.026, 14).rotateX(Math.PI / 2), 0xb9bfc7], [cyl(0.005, 0.014, 0.006, 0.026, 0, 8), 0xd6dae0], [box(0.026, 0.009, 0.002, 0, 0.002, 0.0135), 0x15181c]])), vc()),
    oc: () => new THREE.Mesh(geo("oc", () => merged([[cyl(0.0185, 0.102, 0, -0.012, 0, 12), 0x16181b], [box(0.036, 0.03, 0.0372, 0, -0.018, 0.0), 0xd8621c], [cyl(0.0150, 0.022, 0, 0.050, 0, 12, 0.0185), 0x24272b], [box(0.013, 0.012, 0.03, 0, 0.058, 0.010), 0xc23a22]])), vc()),
    keys: function () {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(geo("keyring", () => {
        const P = [[new THREE.TorusGeometry(0.026, 0.0022, 6, 18), 0xaeb4bc]];
        const key = (a, c) => { const k = merged([[new THREE.TorusGeometry(0.009, 0.003, 5, 10).translate(0, -0.013, 0), c], [box(0.005, 0.045, 0.0025, 0, -0.044, 0), c], [box(0.010, 0.012, 0.0025, 0.004, -0.060, 0), c]]); k.rotateZ(a); k.translate(Math.sin(a) * 0.024, -Math.cos(a) * 0.024, 0.0015 * a * 10); return k; };
        return mergedKeep([merged(P), key(0.5, 0xb99a4c), key(0.95, 0xaeb4bc), key(-0.45, 0x8d939b), key(-1.0, 0xb99a4c)]);
      }), vc());
      ring.position.y = -0.012;
      const one = new THREE.Mesh(geo("onekey", () => merged([[new THREE.TorusGeometry(0.012, 0.0035, 5, 12).rotateY(Math.PI / 2), 0xc4a75a], [box(0.006, 0.006, 0.062, 0, 0, 0.042), 0xc4a75a], [box(0.0035, 0.014, 0.016, 0, -0.008, 0.063), 0xc4a75a]])), vc());
      g.add(ring, one); g.userData = { one: one }; return g;
    },
    mug: () => new THREE.Mesh(geo("mug", () => merged([[cyl(0.036, 0.092, 0, 0, 0, 14, 0.038), 0xe9e6dc], [cyl(0.0325, 0.002, 0, 0.0395, 0, 14), 0x3a2212], [new THREE.TorusGeometry(0.024, 0.0055, 6, 12).translate(0.052, 0, 0), 0xe9e6dc]])), vc()),
    bag: () => new THREE.Mesh(geo("bag", () => merged([[box(0.10, 0.13, 0.012, 0, 0, 0), 0xcfd5d6], [box(0.10, 0.012, 0.014, 0, 0.062, 0), 0xb3362a], [box(0.05, 0.03, 0.016, 0, -0.02, 0), 0x3b3f45]])), vc()),
    shield: function () {
      /* the standard 24 x 36 in curved polycarbonate body shield (world/
         armorykit.js draws the ones in the gun room's rack): its convex face
         out (+z), origin at the grip behind it */
      const R = 0.95, W = 0.61, H = 0.915, half = W / 2 / R, gy = 0.42;
      const root = new THREE.Group();
      const pane = new THREE.Mesh(geo("shieldpane", () => new THREE.CylinderGeometry(R, R, H, 14, 1, true, -half, half * 2).translate(0, H / 2 - gy, -R + 0.077)),
        mat("poly", { color: 0xcfe0e6, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false }));
      const word = new THREE.Mesh(geo("shieldword", () => new THREE.CylinderGeometry(R + 0.002, R + 0.002, 0.10, 8, 1, true, -0.20, 0.40).translate(0, 0.76 - gy, -R + 0.077)), wordMat());
      const rim = new THREE.Mesh(geo("shieldrim", () => {
        const P = [];
        for (const y of [0.006, H - 0.006]) { const a = new THREE.TorusGeometry(R, 0.009, 5, 14, half * 2); a.rotateX(Math.PI / 2); a.rotateY(half - Math.PI / 2); a.translate(0, y - gy, -R + 0.077); P.push([a, 0x121315]); }
        for (const s of [-1, 1]) P.push([cyl(0.009, H, Math.sin(s * half) * R, H / 2 - gy, Math.cos(half) * R - R + 0.077, 6), 0x121315]);
        P.push([box(0.04, 0.30, 0.01, 0, 0, 0.065), 0x6d737a], [box(0.03, 0.03, 0.06, 0, -0.09, 0.035), 0x6d737a], [box(0.03, 0.03, 0.06, 0, 0.09, 0.035), 0x6d737a], [cyl(0.016, 0.21, 0, 0, 0, 8), 0x1a1a1a], [box(0.14, 0.06, 0.025, 0, 0.20, 0.052), 0x1b1c1e]);
        return merged(P);
      }), vc());
      root.add(pane, word, rim); return root;
    },
  };
  function mergedKeep(list) { const U = THREE.BufferGeometryUtils || CBZ.BGU, f = U && (U.mergeGeometries || U.mergeBufferGeometries); return f ? f.call(U, list) : list[0]; }
  let _word = null;
  function wordMat() {
    if (_word) return _word;
    const c = document.createElement("canvas"); c.width = 256; c.height = 64; const x = c.getContext("2d");
    x.fillStyle = "#f4f6f8"; x.font = "bold 46px Arial, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("CERT", 128, 34);
    _word = new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c), transparent: true, side: THREE.DoubleSide, depthWrite: false }); _word._shared = true;
    return _word;
  }
  const POOL = {};
  function take(kind) {
    const L = POOL[kind] || (POOL[kind] = []);
    const o = L.pop() || BUILD[kind]();
    o.userData.kind = kind; o.userData.dynamic = true; o.visible = true;
    o.traverse(function (m) { if (m.isMesh) { m.castShadow = kind === "shield" || kind === "board"; m.userData.dynamic = true; } });
    return o;
  }
  function give(o) {
    if (!o) return;
    if (o.parent) o.parent.remove(o);
    const L = POOL[o.userData.kind] || (POOL[o.userData.kind] = []);
    if (L.indexOf(o) < 0) L.push(o);
  }
  // a thing in a closed hand: upright along the thumb, its face to the knuckles
  const _x = new V3(), _y = new V3(), _z = new V3();
  function seat(ch, arm, o, pose, off) {
    const cap = capOf(ch, arm); if (!cap) return false;
    const s = cap.userData.side < 0 ? -1 : 1, c = CBZ.charArmTo.contactOf(pose);
    _y.set(-s, 0, 0); _z.set(0, 0, -1); _x.crossVectors(_y, _z);
    _m.makeBasis(_x, _y, _z);
    cap.add(o); o.quaternion.setFromRotationMatrix(_m);
    o.position.set(c[0] * s, c[1], c[2]);
    cap.updateWorldMatrix(true, false); _s.setFromMatrixScale(cap.matrixWorld);
    const k = 1 / (_s.x || 1); o.scale.setScalar(k);
    if (off) { _a.set(off[0], off[1], off[2]).multiplyScalar(k).applyQuaternion(o.quaternion); o.position.add(_a); }
    return true;
  }
  // (lay a thing in the hand where it now is in the world)
  function weld(cap, o) { cap.updateWorldMatrix(true, false); _m2.copy(cap.matrixWorld).invert().multiply(_m); _m2.decompose(o.position, o.quaternion, o.scale); cap.add(o); }
  // a thing carried on the body, in the body's frame (rig units in, metres model)
  function carry(ch, o) { if (o.parent !== ch.body) ch.body.add(o); o.scale.setScalar(upm(ch)); }

  // ---- one hand -----------------------------------------------------------------
  /* His hand goes from where it was (kept in the body's frame, so it comes
     along if he walks) to P, over the act's own weight; the back of the hand
     toward N and the fingers along F. */
  function hand(S, arm, P, N, F, pose) {
    const ch = S.ch, A = CBZ.charArmTo; if (!A || !A.plant) return null;
    const H = S.h[arm];
    if (!H.on) {
      H.on = true; H.u = 0; H.pose = pose;
      if (A.crease && A.crease(ch, arm, H.from)) ch.body.worldToLocal(H.from); else H.from.copy(P).applyMatrix4(_m.copy(ch.body.matrixWorld).invert());
    }
    H.live = S.frame;
    let k = 1;
    if (S.rel >= 0) k = S.w * S.w;
    else {
      H.u = Math.min(1, H.u + S.dt / (H.dur || S.def.in || 0.28));
      if (H.u < 1) {
        const e = smooth(H.u);
        ch.body.localToWorld(_a.copy(H.from)); _a.lerp(P, e);
        bd(ch, 0, 0, 1, _b); _a.addScaledVector(_b, 0.05 * Math.sin(Math.PI * e));     // (round the body, not through it)
        P = _a; k = Math.min(1, H.u * 5);
      }
    }
    const r = A.plant(ch, P, arm, N, F, k, pose);
    H.pose = pose; H.gap = r;
    return r;
  }
  function letGo(S, arm) {
    const H = S.h[arm]; if (!H.on) return; H.on = false;
    if (CBZ.charArmTo && CBZ.charArmTo.contactRelease) CBZ.charArmTo.contactRelease(S.ch, arm);
  }
  const landed = (S, arm) => S.h[arm].on && S.h[arm].u >= 1;
  function down(S, k) { S.low = k; S.ch.crouch = k; if (S.a === CBZ.player) S.a._kneel = k; }

  // ---- the acts ---------------------------------------------------------------------
  const ACTS = {
    mic: {
      arms: "l", alt: "r", in: 0.26, out: 0.30, eye: 0.72,
      step(S) {
        const ch = S.ch, m = upm(ch), P = ch.profile || {}, sh = shoulderY(ch), side = S.arm === "l" ? 1 : -1;
        const top = TS(ch) ? TS(ch).base + (P.torsoH || 0.95) : sh + 0.05, y = top - 0.375 * (P.torsoH || 0.95);
        bp(ch, 0.012 * side * m, y + 0.004 * m, frontZ(ch, 0, y) + 0.030 * m, _p);
        hand(S, S.arm, _p, bd(ch, 0.55 * side, 0.10, 0.85, _n), bd(ch, -1 * side, 0.45, -0.25, _f), "grip");
        S.want.nx = 0.24; S.want.ny = 0.10 * side; S.want.nz = -0.05 * side;
        if (!S.keyed && landed(S, S.arm)) {
          S.keyed = S.t; click(S.a, 0.5);
          if (S.o.onKey) S.o.onKey(S.a);
        }
        return !(S.keyed && S.t - S.keyed > (S.o.secs || 1.2));
      },
      end(S) { if (S.keyed) click(S.a, 0.3); },
    },
    board: {
      arms: "lr", in: 0.35, out: 0.30, hold: true, eye: (S) => 0.95 * S.m,
      begin(S) { S.board = take("board"); S.pen = take("pen"); S.pen.visible = false; S.m = 0; S.mode = S.o.mode || "carry"; S.tk = 0; S.row = 0; const u = S.board.userData; sheet(u.ctx); u.tx.needsUpdate = true; S.tick = function () { S.mode = "write"; if (S.tk <= 0) S.tk = 0.62; S.want.done = false; }; },
      step(S, dt) {
        const ch = S.ch, m = upm(ch), sh = shoulderY(ch), B = S.board;
        S.m = ease(S.m, S.mode === "carry" ? 0 : 1, 9, dt); const k = S.m;
        S.want.bx = ease(S.want.bx, S.peek ? 0.17 : 0, 7, dt);                      // (leaned in to the bars)
        // hugged to his chest on the walk; out flat on the forearm to write
        const yc = sh - 0.40 * m, yw = sh - 0.30 * m, zc = frontZ(ch, 0.05, yc) + 0.020 * m, zw = frontZ(ch, 0.05, yw) + 0.175 * m;
        carry(ch, B); B.visible = true;
        B.position.set(0.055 * m + (0.03 - 0.055) * m * k, yc + (yw - yc) * k, zc + (zw - zc) * k);
        // its face: to his chest, then up at his eyes
        _q.setFromEuler(_e.set(0, Math.PI, 0.10)); _q2.setFromEuler(_e.set(-0.98, 0, 0.06)); B.quaternion.copy(_q).slerp(_q2, k);
        ch.body.updateWorldMatrix(true, true);
        // the left: over the back of it, then under it
        B.localToWorld(_p.set(k > 0.5 ? -0.085 : 0.045, -0.02 - 0.05 * k, -0.004));
        _n.set(0, 0, -1).transformDirection(B.matrixWorld);
        bd(ch, -1, 0.25 * (1 - k), 0.10 + 0.5 * k, _f);
        hand(S, "l", _p, _n, _f, "plant");
        // the right: with the pen on the line, only while he writes
        const H = S.h.r;
        if (S.mode === "write" && k > 0.5) {
          const row = S.row % 12, tk = S.tk > 0 ? 1 - S.tk / 0.62 : 0;
          const u = B.userData, sx = tk <= 0.35 ? 0 : tk < 0.5 ? (tk - 0.35) / 0.15 : tk < 0.72 ? 1 + (tk - 0.5) / 0.22 : 2;
          const lift = tk > 0 && tk > 0.33 && tk < 0.74 ? 0 : 0.010;
          const px = 0.022 + (sx < 1 ? 0.006 * sx : 0.006 + 0.012 * (sx - 1)), py = 0.072 - row * 0.0172 + (sx < 1 ? -0.006 * sx : -0.006 + 0.012 * (sx - 1));
          B.localToWorld(_c.set(px, py, 0.004 + lift));                                     // the nib
          B.localToWorld(_p.set(px + 0.020, py - 0.020, 0.004 + lift + 0.046));             // the pinch
          _n.set(0.62, 0.10, 0.75).transformDirection(B.matrixWorld);
          _f.set(-0.62, 0.42, -0.55).transformDirection(B.matrixWorld);
          _s.copy(_c);
          hand(S, "r", _p, _n, _f, "card");
          if (landed(S, "r")) {
            if (!S.penIn) {                                                                  // the pen, nib on the paper, laid into the pinch
              S.penIn = true; S.pen.visible = true; const cap = capOf(ch, "r");
              if (cap) { _y.copy(_p).sub(_s).normalize(); _x.set(1, 0, 0).cross(_y).normalize(); _z.crossVectors(_x, _y); _m.makeBasis(_x, _y, _z).setPosition(_s); weld(cap, S.pen); }
            }
            if (S.tk > 0) {
              S.tk -= dt;
              if (S.tk <= 0.25 && !S.inked) {
                S.inked = true; const c = u.ctx, x0 = 53, y0 = 30 + row * 8; c.strokeStyle = "#1c2f63"; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + 3, y0 + 3); c.lineTo(x0 + 9, y0 - 4); c.stroke(); u.tx.needsUpdate = true; S.row++;
                at(S.a, "paper", { ref: 3, volume: 0.35, gap: 0.2 });
              }
              if (S.tk <= 0) { S.tk = 0; S.inked = false; S.row -= 0; S.hold = 0.18; }
            } else if (S.hold > 0) { S.hold -= dt; if (S.hold <= 0) { S.mode = "carry"; } }
          }
          S.want.nx = 0.34; S.want.ny = 0;
        } else {
          if (H.on) { letGo(S, "r"); S.pen.visible = false; S.penIn = false; if (S.pen.parent) S.pen.parent.remove(S.pen); }
          // read off: down to the line, up at the men
          S.want.nx = S.mode === "read" ? ease(S.want.nx, Math.sin(S.t * 2.0) > -0.25 ? 0.36 : 0.02, 7, dt) : 0; S.want.ny = 0;
        }
        return !(S.o.secs && S.t > S.o.secs);
      },
      end(S) { give(S.board); give(S.pen); S.board = S.pen = null; },
    },
    clicker: {
      arms: "l", in: 0.3, out: 0.3, hold: true, eye: 0.70,
      begin(S) { S.o3 = take("clicker"); S.tk = 0; S.m = 0; S.tick = function () { S.tk = 0.42; S.clk = false; }; },
      step(S, dt) {
        const ch = S.ch, m = upm(ch), sh = shoulderY(ch);
        if (S.tk > 0) S.tk -= dt;
        S.m = ease(S.m, S.tk > 0 ? 1 : 0, 11, dt);
        if (S.m > 0.04) {
          bp(ch, 0.13 * m, sh - (0.42 - 0.12 * S.m) * m, frontZ(ch, 0, sh - 0.3 * m) + 0.16 * m, _p);
          hand(S, "l", _p, bd(ch, 0.9, -0.1, 0.2, _n), bd(ch, -0.1, 0.45, 1, _f), "grip");
          if (S.tk > 0 && S.tk < 0.2 && !S.clk) { S.clk = true; at(S.a, "click", { ref: 4, volume: 0.6, gap: 0.1 }); }
        } else if (S.h.l.on) letGo(S, "l");
        if (!S.in3) { S.in3 = true; if (S.ch.setHandPose) S.ch.setHandPose("l", "grip"); seat(ch, "l", S.o3, "grip", [0, 0.012, 0]); }
        S.want.nx = 0.16 * S.m; S.want.bx = ease(S.want.bx, S.peek ? 0.17 : 0, 7, dt);
        return true;
      },
      end(S) { give(S.o3); S.o3 = null; },
    },
    torch: {
      arms: "r", in: 0.25, out: 0.35, hold: true,
      step(S) {
        const ch = S.ch, m = upm(ch), sh = shoulderY(ch), A = CBZ.charArmTo, at = S.o.at;
        if (!at) return false;
        // overhand, beside his head, down the line of his eyes
        bp(ch, -0.24 * m, sh + 0.02 * m, frontZ(ch, 0, sh - 0.1) + 0.02 * m, _p);
        _a.copy(at).sub(_p).normalize(); _p.addScaledVector(_a, 0.24);
        A(ch, _p, "r", Math.min(1, S.w * S.w));
        S.want.nx = 0.10;
        return true;
      },
    },
    hands: {
      arms: "lr", in: 0.26, out: 0.28, hold: true,
      step(S, dt) {
        for (const arm of ["l", "r"]) {
          const fn = S.o[arm]; _out.pose = "plant";
          if (fn && fn(_out, S) !== false) { _p.copy(_out.p); _n.copy(_out.n); _f.copy(_out.f); hand(S, arm, _p, _n, _f, _out.pose); }
          else if (S.h[arm].on) letGo(S, arm);
        }
        S.want.bx = ease(S.want.bx, S.o.lean || 0, 6, dt); S.want.nx = ease(S.want.nx, S.o.nod || 0, 6, dt); S.want.by = ease(S.want.by, S.o.turn || 0, 6, dt);
        // (down on his haunches to it: the rig's own crouch)
        const low = !!S.o.low && S.rel < 0; if (low !== !!S.low) down(S, low);
        return !(S.o.secs && S.t > S.o.secs);
      },
      end(S) { if (S.low) down(S, false); },
    },
    oc: {
      arms: "r", in: 0.20, out: 0.30,
      begin(S) { S.ph = "draw"; S.pt = 0; S.o3 = take("oc"); S.o3.visible = false; S.aim = new V3(); S.noz = new V3(); },
      step(S, dt) {
        const ch = S.ch, m = upm(ch), sh = shoulderY(ch); S.pt += dt;
        if (S.ph === "draw") {                                                    // to the pouch on the front of his belt
          beltPt(ch, OC_AT, 0.02, 0.055, _p);
          hand(S, "r", _p, bd(ch, -0.75, 0.05, 0.65, _n), bd(ch, 0.25, -0.9, 0.15, _f), "grip");
          if (landed(S, "r")) { S.ph = "raise"; S.pt = 0; seat(ch, "r", S.o3, "grip", [0, 0.012, 0]); S.o3.visible = true; bp(ch, 0, 0, 0, _a); beltPt(ch, OC_AT, 0.02, 0.055, S.noz); ch.body.worldToLocal(S.noz); snd(S.a, "cloth", 0.5); }
          return true;
        }
        const live1 = S.o.at && S.o.at(S.aim) !== false;
        if (S.ph === "raise" || S.ph === "spray" || S.ph === "after") {
          const u = S.ph === "raise" ? smooth(S.pt / 0.24) : 1;
          bp(ch, -((ch.profile && ch.profile.armX) || 0.55) * 0.72, sh - 0.02 * m, 0, _a);
          _b.copy(S.aim).sub(_a); const far = _b.length() || 1; _b.multiplyScalar(1 / far);
          _c.copy(_a).addScaledVector(_b, 0.50);                                   // the arm out, not locked
          ch.body.localToWorld(_p.copy(S.noz)); _p.lerp(_c, u);
          _n.set(0, 1, 0).cross(_b).negate().normalize();                          // the back of the hand outward
          hand(S, "r", _p, _n, _b, "grip");
          S.want.nx = 0.04; S.want.by = ease(S.want.by, -0.22, 8, dt);
          if (S.ph === "raise" && S.pt >= 0.26) { S.ph = "spray"; S.pt = 0; }
          else if (S.ph === "spray") {
            const o = S.o3; o.updateWorldMatrix(true, false); o.localToWorld(_s.set(0, 0.058, 0.030));
            if (live1 && S.o.onSpray) S.o.onSpray(S.a, _s, S.aim, dt);
            if (S.pt >= (S.o.secs || 0.8) || !live1) { S.ph = "after"; S.pt = 0; if (S.o.onDone) S.o.onDone(S.a); }
          } else if (S.ph === "after" && S.pt > 0.45) { S.ph = "stow"; S.pt = 0; S.noz.copy(_p); ch.body.worldToLocal(S.noz); }
          return true;
        }
        const u = smooth(S.pt / 0.32); S.want.by = ease(S.want.by, 0, 8, dt); S.want.nx = 0;
        beltPt(ch, OC_AT, 0.02, 0.055, _c); ch.body.localToWorld(_p.copy(S.noz)); _p.lerp(_c, u);
        bd(ch, 0, 0, 1, _b); _p.addScaledVector(_b, 0.05 * Math.sin(Math.PI * u));
        hand(S, "r", _p, bd(ch, -0.75, 0.05, 0.65, _n), bd(ch, 0.25, -0.9 * u, 1 - 0.85 * u, _f), "grip");
        if (S.pt > 0.32) { S.o3.visible = false; return false; }
        return true;
      },
      end(S) { give(S.o3); S.o3 = null; },
    },
    burning: {
      arms: "lr", in: 0.22, out: 0.6, sym: true,
      step(S, dt) {
        const ch = S.ch, R = ch.faceRest, nk = ch.neck; if (!nk) return false;
        const hs = (ch.profile && ch.profile.headSize) || 0.6, m = upm(ch), left = (S.o.secs || 6) - S.t;
        const ey = R ? R.eyeY : hs * 0.5, ez = (R ? R.eyeZ : hs * 0.5) + 0.020 * m, ex = R ? Math.abs(R.eyeX) : 0.11;
        S.fit = Math.max(0, (S.fit || 0) - dt * 1.7);
        if ((S.next = (S.next == null ? 0.35 : S.next) - dt) <= 0) {               // coughing it out, worse at first
          S.fit = 1; S.next = 0.9 + 1.4 * ((S.t * 7.31) % 1) + (left < 2.5 ? 0.8 : 0); cough(S.a);
        }
        const c = S.fit > 0 ? Math.abs(Math.sin(S.fit * 9)) * S.fit : 0, bad = clamp(left / 3, 0.35, 1);
        const shake = Math.sin(S.t * 5.2) * 0.16 * bad;
        S.want.nx = 0.42 * bad + 0.16 * c; S.want.ny = shake; S.want.nz = 0.06 * Math.sin(S.t * 3.1);
        S.want.bx = 0.34 * bad + 0.18 * c; S.want.by = 0.10 * Math.sin(S.t * 2.3) * bad;
        const rub = Math.sin(S.t * 9) * 0.010 * m;
        for (const arm of ["l", "r"]) {
          const s = arm === "l" ? 1 : -1;
          if (S.busy && S.busy[arm]) continue;
          if (arm === "l" && left < 1.6) { if (S.h.l.on) letGo(S, "l"); continue; }  // at the end one hand is still wiping
          nk.localToWorld(_p.set(s * (ex + 0.012 * m), ey - 0.012 * m + rub * s, ez + 0.004 * m));
          nk.getWorldQuaternion(_q2); _n.set(s * 0.30, 0.05, 1).normalize().applyQuaternion(_q2); _f.set(-s * 0.35, 1, 0.05).normalize().applyQuaternion(_q2);
          hand(S, arm, _p, _n, _f, "plant");
        }
        return left > 0;
      },
    },
    keys: {
      arms: "r", in: 0.24, out: 0.30,
      begin(S) { S.ph = "belt"; S.pt = 0; S.o3 = take("keys"); S.o3.visible = false; S.noz = new V3(); },
      step(S, dt) {
        const ch = S.ch, o = S.o; S.pt += dt;
        if (S.ph === "belt") {
          beltPt(ch, -118, 0.03, 0.05, _p);
          hand(S, "r", _p, bd(ch, -1, 0, -0.15, _n), bd(ch, 0.1, -1, 0.1, _f), "card");
          if (landed(S, "r")) { S.ph = "reach"; S.pt = 0; S.noz.copy(_p); ch.body.worldToLocal(S.noz); S.o3.visible = true; jingle(S.a, 0.7); }
          return true;
        }
        // the lock: he stands in front of it, the key goes in along -normal
        _c.set(o.x, o.y, o.z); _b.set(-(o.nx || 0), 0, -(o.nz || 1));                // into the door
        const reach = S.ph === "reach" ? smooth(S.pt / 0.34) : 1;
        const out = S.ph === "reach" ? 0.135 : S.ph === "in" ? 0.135 - 0.055 * smooth(S.pt / 0.16) : S.ph === "out" ? 0.080 + 0.055 * smooth(S.pt / 0.15) : 0.080;
        const turn = S.ph === "turn" ? smooth(S.pt / 0.26) : S.ph === "out" ? 1 : 0;
        if (S.ph !== "stow") {
          _c.addScaledVector(_b, -out); ch.body.localToWorld(_p.copy(S.noz)); _p.lerp(_c, reach);
          _n.set(0, 1, 0); _q2.setFromAxisAngle(_b, -1.25 * turn); _x.crossVectors(_b, _n); _n.lerp(_x, 0.35).normalize().applyQuaternion(_q2);
          hand(S, "r", _p, _n, _b, "card");
          S.want.nx = 0.26; S.want.bx = 0.06;
          if (!S.kin) { S.kin = true; const cap = capOf(ch, "r"); if (cap) { _y.set(0, 1, 0); _x.crossVectors(_y, _b).normalize(); _y.crossVectors(_b, _x); _m.makeBasis(_x, _y, _b).setPosition(_p); weld(cap, S.o3); } }
          if (S.ph === "reach" && S.pt > 0.36) { S.ph = "in"; S.pt = 0; snd(S.a, "key", 0.55); }
          else if (S.ph === "in" && S.pt > 0.2) { S.ph = "turn"; S.pt = 0; }
          else if (S.ph === "turn" && S.pt > 0.34) { if (!S.turned) { S.turned = true; snd(S.a, "metal_hit", 0.35); if (o.onTurn) o.onTurn(S.a); } if (S.pt > 0.5) { S.ph = "out"; S.pt = 0; } }
          else if (S.ph === "out" && S.pt > 0.18) { S.ph = "stow"; S.pt = 0; S.noz.copy(_p); ch.body.worldToLocal(S.noz); jingle(S.a, 0.5); }
          return true;
        }
        const u = smooth(S.pt / 0.34); S.want.nx = 0; S.want.bx = 0;
        beltPt(ch, -118, 0.03, 0.05, _c); ch.body.localToWorld(_p.copy(S.noz)); _p.lerp(_c, u);
        hand(S, "r", _p, bd(ch, -1, 0.2 * (1 - u), -0.15, _n), bd(ch, 0.1, -u, 1 - 0.9 * u, _f), "card");
        if (S.pt > 0.36) { S.o3.visible = false; return false; }
        return true;
      },
      end(S) { give(S.o3); S.o3 = null; },
    },
    mug: {
      arms: "r", in: 0.4, out: 0.35, hold: true,
      begin(S) { S.o3 = take("mug"); S.m = 0; S.sip = 2 + (S.a.id || 0) % 4; },
      step(S, dt) {
        const ch = S.ch, m = upm(ch), sh = shoulderY(ch), nk = ch.neck, R = ch.faceRest;
        if ((S.sip -= dt) <= 0 && !(S.a._sayT > 0)) { S.sip = 7 + ((S.t * 3.7) % 1) * 7; S.up = 1.5; }
        if (S.up > 0) S.up -= dt;
        S.m = ease(S.m, S.up > 0.35 ? 1 : 0, 5, dt); const k = S.m;
        bp(ch, -0.10 * m, sh - 0.27 * m, frontZ(ch, 0, sh - 0.27 * m) + 0.12 * m, _p);
        if (nk && R) { nk.localToWorld(_c.set(-0.012 * m, R.mouthY - 0.030 * m, R.lipZ + 0.046 * m)); _p.lerp(_c, k); }
        // tipped to the mouth: the thumb side leans back to him
        bd(ch, -1, 0, 0.12, _n); bd(ch, 0.62, 0.20 + 0.45 * k, 0.75, _f);
        hand(S, "r", _p, _n, _f, "hold034");
        if (!S.in3) { S.in3 = true; seat(ch, "r", S.o3, "hold034", [0, 0.004, 0]); }
        S.want.nx = -0.16 * k;
        return true;
      },
      end(S) { give(S.o3); S.o3 = null; },
    },
    bag: {                                                                          // what he found, bagged and into his pocket
      arms: "r", in: 0.2, out: 0.3, eye: 0.45,
      begin(S) { S.o3 = take("bag"); S.noz = new V3(); },
      step(S) {
        const ch = S.ch, m = upm(ch), sh = shoulderY(ch), u = smooth((S.t - 1.0) / 0.5);
        bp(ch, -0.05 * m, sh - 0.20 * m, frontZ(ch, 0, sh - 0.2 * m) + 0.24 * m, _p); beltPt(ch, -70, 0.10, 0.05, _c); _p.lerp(_c, u);
        hand(S, "r", _p, bd(ch, -0.6, 0.2, 0.75 - 0.5 * u, _n), bd(ch, 0.5, 0.7 - 1.7 * u, 0.4, _f), "card");
        if (!S.in3) { S.in3 = true; seat(ch, "r", S.o3, "card", [0, 0.05, 0.02]); }
        S.want.nx = 0.28 * (1 - u);
        return S.t < 1.55;
      },
      end(S) { give(S.o3); S.o3 = null; },
    },
    log: {                                                                          // writing in the book on the desk
      arms: "lr", in: 0.4, out: 0.35, hold: true,
      begin(S) { S.pen = take("pen"); S.pen.visible = false; },
      step(S, dt) {
        const ch = S.ch, o = S.o, m = upm(ch), wr = S.t % 5.5 < 3.6 && S.t > 0.7, w = wr ? S.t * 11 : 0;
        _s.set(o.x + 0.06 * Math.sin(S.t * 0.55) + 0.010 * Math.sin(w), o.y + (wr ? 0.001 : 0.012), o.z + 0.006 * Math.cos(w * 1.3) + 0.01 * Math.floor(S.t / 5.5));
        ch.group.getWorldQuaternion(_q2); _b.set(0, 0, 1).applyQuaternion(_q2); _x.set(-1, 0, 0).applyQuaternion(_q2);      // ahead of him, his right
        _p.copy(_s).addScaledVector(_x, 0.022).addScaledVector(_b, -0.020); _p.y += 0.045; _c.copy(_p);
        _n.copy(_x).multiplyScalar(0.6); _n.y = 0.75; _f.copy(_b).multiplyScalar(0.62).addScaledVector(_x, -0.45); _f.y = -0.5;
        hand(S, "r", _p, _n, _f, "card");
        if (landed(S, "r") && !S.penIn) { S.penIn = true; S.pen.visible = true; const cap = capOf(ch, "r"); if (cap) { _y.copy(_c).sub(_s).normalize(); _a.set(1, 0, 0).cross(_y).normalize(); _z.crossVectors(_a, _y); _m.makeBasis(_a, _y, _z).setPosition(_s); weld(cap, S.pen); } }
        _p.set(o.x, o.y, o.z).addScaledVector(_x, -0.24).addScaledVector(_b, -0.03); _n.set(0, 1, 0); _f.copy(_b).addScaledVector(_x, 0.45);
        hand(S, "l", _p, _n, _f, "plant");
        S.want.bx = ease(S.want.bx, 0.30, 5, dt); S.want.nx = ease(S.want.nx, wr ? 0.36 : 0.05, 4, dt);
        return !(o.secs && S.t > o.secs);
      },
      end(S) { give(S.pen); S.pen = null; },
    },
    shield: {
      arms: "l", in: 0.35, out: 0.3, hold: true,
      begin(S) { S.o3 = take("shield"); S.up = 0; S.tk = 0; S.tap = function () { S.tk = 0.34; S.hit = false; }; },
      step(S, dt) {
        const ch = S.ch, m = upm(ch), sh = shoulderY(ch), O = S.o3, run = (ch._abSpd || 0) > 2.6;
        S.up = ease(S.up, run || S.low ? 0 : 1, 6, dt); const k = S.up, bob = Math.sin((ch.phase || 0) * 2) * 0.010 * m;
        if (S.tk > 0) { S.tk -= dt; if (S.tk < 0.17 && !S.hit) { S.hit = true; at(S.a, "thud", { ref: 9, volume: 0.8, gap: 0.05 }); } }
        carry(ch, O);
        const y = sh - (0.30 - 0.02 * k) * m;
        O.position.set((0.17 - 0.07 * k) * m, y + bob, frontZ(ch, 0, y) + (0.20 + 0.06 * k + 0.16 * Math.sin(Math.PI * Math.min(1, S.kick || 0))) * m);
        O.quaternion.setFromEuler(_e.set(-0.10 + (S.brace ? 0.08 : 0), 0.18 * (1 - k) + 0.05, 0));
        ch.body.updateWorldMatrix(true, true);
        O.localToWorld(_p.set(0, 0, 0)); _n.set(1, 0, 0).transformDirection(O.matrixWorld); _f.set(0, 0.1, 1).transformDirection(O.matrixWorld);
        hand(S, "l", _p, _n, _f, "grip");
        // the stick: up beside his ear, and onto the shield's edge to the step
        const t = S.tk > 0 ? Math.sin(Math.PI * (1 - S.tk / 0.34)) : 0;
        bp(ch, (-0.27 + 0.14 * t) * m, sh + (0.02 - 0.05 * t) * m, frontZ(ch, 0, sh) + (0.08 + 0.13 * t) * m, _p);
        if (!run && !(S.a._vbS && S.a._vbS.st)) CBZ.charArmTo(ch, _p, "r", 0.35 * S.w);
        S.want.bx = S.brace ? 0.12 : 0.05; S.want.nx = 0.02;
        return true;
      },
      end(S) { give(S.o3); S.o3 = null; },
    },
    show: {                                                                         // what came out of his pocket, up where they can both see it
      arms: "r", in: 0.28, out: 0.32, eye: 0.42,
      begin(S) { S.o3 = thing(S.o.item); },
      step(S) {
        const ch = S.ch, m = upm(ch), sh = shoulderY(ch), w = 0.008 * m * Math.sin(S.t * 2.1);
        bp(ch, -0.11 * m, sh - 0.07 * m + w, frontZ(ch, 0, sh - 0.1 * m) + 0.27 * m, _p);
        hand(S, "r", _p, bd(ch, -0.55, 0.10, 0.80, _n), bd(ch, 0.35, 0.85, 0.35, _f), "card");
        if (!S.in3 && S.h.r.u > 0.3) { S.in3 = true; hang(ch, "r", S.o3); }
        S.want.nx = 0.10;
        return S.t < (S.o.secs || 1.6) + 0.28;
      },
      end(S) { put(S.o3); S.o3 = null; },
    },
    pass: {                                                                         // between two bodies, at the belt; neither looks at it
      arms: "r", in: 0.40, out: 0.40, eye: 0.70,
      begin(S) { if (S.o.gives) S.o3 = thing(S.o.gives); S.noz = new V3(); },
      step(S) {
        const ch = S.ch, m = upm(ch), M = S.o.meet, y = (ch.hipY || 0.95) + 0.02 * m, giving = !!S.o.gives, over = S.t > 0.72, put1 = over ? smooth((S.t - 0.86) / 0.42) : 0;
        bp(ch, -0.05 * m, y, frontZ(ch, 0, y) + 0.24 * m, _p);
        if (M) { bp(ch, 0, 0, 0, _a); _p.x = M.x + (_a.x - M.x) * 0.10; _p.z = M.z + (_a.z - M.z) * 0.10; }        // (each palm its own side of the middle)
        if (put1) { beltPt(ch, -76, 0.10, 0.05, _c); _p.lerp(_c, put1); }                                               // what he was given, away; the other hand just drops
        hand(S, "r", _p, bd(ch, -0.75, (giving ? 0.55 : -0.55) * (1 - put1), 0.1, _n), bd(ch, 0.12, -0.12 - 0.9 * put1, 1 - 0.8 * put1, _f), giving === over ? "open" : "card");
        if (over && !S.over) { S.over = true; if (giving) { put(S.o3); S.o3 = null; } else if (S.o.takes) { S.o3 = thing(S.o.takes); S.in3 = false; } }
        if (S.o3 && !S.in3) { S.in3 = true; hang(ch, "r", S.o3); }
        S.want.nx = -0.03;
        return S.t < (giving ? 0.95 : 1.32);
      },
      end(S) { put(S.o3); S.o3 = null; },
    },
  };
  // a thing with a name, in the pinch: its own model, its long side out past the thumb
  const NAMED = {};
  function thing(name) {
    const L = NAMED[name] || (NAMED[name] = []); if (L.length) { const o = L.pop(); o.visible = true; return o; }
    const R = CBZ.shiftRoom, own = /^block keys$/i.test(name) && R && R.mesh && R.mesh.keys; let m = null;
    if (own) { m = twinOf(own, (x) => x); m.visible = true; m.position.set(0, 0, 0); m.quaternion.identity(); } else try { m = CBZ.itemAssetPickup ? CBZ.itemAssetPickup(name, { item: name }, {}) : null; } catch (e) { m = null; }
    if (!m) m = take("bag");
    const B = new THREE.Box3().setFromObject(m), s = B.getSize(new V3()), c = B.getCenter(new V3()), g = new THREE.Group(), o = new THREE.Group();
    m.position.sub(c); g.add(m); g.scale.setScalar(Math.min(1, 0.2 / (Math.max(s.x, s.y, s.z) || 0.1)));
    if (s.x >= s.y && s.x >= s.z) g.rotation.z = Math.PI / 2; else if (s.z >= s.y) g.rotation.x = -Math.PI / 2;
    o.add(g); o.userData = { named: name, dynamic: true }; o.traverse(function (q) { q.userData.dynamic = true; });
    return o;
  }
  const hang = (ch, arm, o) => o && seat(ch, arm, o, "card", [0, 0.03, 0.02]);
  function put(o) { if (!o) return; if (o.parent) o.parent.remove(o); const L = NAMED[o.userData.named]; if (L && L.indexOf(o) < 0) L.push(o); }
  const OC_AT = -58;
  const _e = new THREE.Euler();
  const _out = { p: new V3(), n: new V3(0, 0, 1), f: new V3(0, 1, 0), pose: "plant" };

  // ---- small sounds --------------------------------------------------------------------
  function snd(a, name, vol) { at(a, name, { ref: 5, volume: vol == null ? 0.6 : vol, gap: 0.12 }); }
  function cough(a) {
    if (!CBZ.cough) return;
    const e = CBZ.player && CBZ.player.pos, q = posOf(a); if (!e || !q) return;
    const d = Math.hypot(q.x - e.x, q.z - e.z);
    if (d < 30) CBZ.cough(0.9, a.gender === "f" || a.female, d);
  }
  // voices made on the spot: the bus gives them their place, near() their reach
  function voice(a, reach) {
    const ctx = CBZ.getAudioCtx && CBZ.getAudioCtx(), p = CBZ.player && CBZ.player.pos, q = posOf(a);
    if (!ctx || ctx.state !== "running" || !p || !q) return null;
    const x = q.x, z = q.z, d = Math.hypot(x - p.x, z - p.z), g = 1 / (1 + (d / reach) * (d / reach));
    if (g < 0.05) return null;
    const bus = CBZ.audioSfxBus && CBZ.audioSfxBus(x, z); return bus ? { ctx: ctx, bus: bus, g: g, t: ctx.currentTime + 0.005 } : null;
  }
  let noise = null;
  function noiseSrc(ctx) {
    if (!noise || noise.sampleRate !== ctx.sampleRate) { noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; return s;
  }
  // the mic button: a tick and a breath of open channel
  function click(a, vol) {
    const v = voice(a, 6); if (!v) return;
    try {
      const s = noiseSrc(v.ctx), f = v.ctx.createBiquadFilter(), g = v.ctx.createGain(); f.type = "bandpass"; f.frequency.value = 2300; f.Q.value = 0.8;
      g.gain.setValueAtTime(0.0001, v.t); g.gain.exponentialRampToValueAtTime(0.10 * vol * v.g, v.t + 0.004); g.gain.exponentialRampToValueAtTime(0.022 * vol * v.g, v.t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, v.t + 0.16);
      s.connect(f); f.connect(g); g.connect(v.bus); s.start(v.t); s.stop(v.t + 0.18);
    } catch (e) {}
  }
  function hiss(a, secs) {
    const v = voice(a, 9); if (!v) return;
    try {
      const s = noiseSrc(v.ctx), f = v.ctx.createBiquadFilter(), g = v.ctx.createGain(); f.type = "highpass"; f.frequency.value = 3200;
      g.gain.setValueAtTime(0.0001, v.t); g.gain.exponentialRampToValueAtTime(0.11 * v.g, v.t + 0.02); g.gain.setValueAtTime(0.09 * v.g, v.t + secs); g.gain.exponentialRampToValueAtTime(0.0001, v.t + secs + 0.08);
      s.connect(f); f.connect(g); g.connect(v.bus); s.start(v.t); s.stop(v.t + secs + 0.1);
    } catch (e) {}
  }
  // a ring of keys: a handful of small bright knocks
  function jingle(a, vol) {
    const v = voice(a, 6); if (!v) return;
    try {
      for (let i = 0; i < 5; i++) {
        const o = v.ctx.createOscillator(), g = v.ctx.createGain(), t = v.t + i * 0.035 + Math.random() * 0.03; o.type = "triangle"; o.frequency.value = 3100 + Math.random() * 3600;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.030 * vol * v.g, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09); o.connect(g); g.connect(v.bus); o.start(t); o.stop(t + 0.1);
      }
    } catch (e) {}
  }

  // ---- the pass ---------------------------------------------------------------------------
  function rig(a) { const ch = a && (a.char || (a === CBZ.player ? CBZ.playerChar : null)); return ch && ch.body && ch.parts ? ch : null; }
  function start(a, act, o) {
    if (a && a.isPlayer) a = CBZ.player;
    const def = ACTS[act], ch = rig(a); if (!def || !ch || a.dead || a.ko > 0) return null;
    // (nobody writes a ticket round a drawn pistol)
    if (a === CBZ.player && CBZ.playerArmed && CBZ.playerArmed() && CBZ.playerHolster) { try { CBZ.playerHolster(true); } catch (e) {} }
    let arm = def.arms;
    const old = on(a, act);
    if (old && old.rel < 0) { if (def.hold) { if (o) { Object.assign(old.o, o); if (o.secs) old.t = 0; if (o.mode) old.mode = o.mode; } return old; } finish(old, true); }
    if (def.alt) {                                                                // (the other hand if this one is holding something)
      for (let i = 0; i < live.length; i++) if (live[i].ch === ch && live[i].def.hold && live[i].arm.indexOf(arm) >= 0) { arm = def.alt; break; }
    }
    for (let i = live.length - 1; i >= 0; i--) {
      const s = live[i]; if (s.ch !== ch || s.name === act) continue;
      if (s.def === ACTS.board && arm === "r" && s.arm === "lr") continue;          // the pen hand is free between cells
      for (const c of arm) if (s.arm.indexOf(c) >= 0) { finish(s, true); break; }
    }
    const S = { a: a, ch: ch, name: act, def: def, arm: arm, o: o || {}, t: 0, w: 0, rel: -1, frame: 0, dt: 0,
      h: { l: { on: false, u: 0, from: new V3(), gap: 0 }, r: { on: false, u: 0, from: new V3(), gap: 0 } },
      want: { nx: 0, ny: 0, nz: 0, bx: 0, by: 0 } };
    if (def.begin) def.begin(S);
    live.push(S);
    return S;
  }
  function on(a, act) { for (let i = 0; i < live.length; i++) if (live[i].a === a && live[i].name === act && live[i].rel < 0) return live[i]; return null; }
  // whose hand is it: the act that has this arm just now, or null
  function arm(a, side) { for (let i = 0; i < live.length; i++) if (live[i].a === a && (live[i].h[side].on || (live[i].rel < 0 && !live[i].def.hold && live[i].arm.indexOf(side) >= 0))) return live[i].name; return null; }
  function stop(a, act) { for (let i = 0; i < live.length; i++) if (live[i].a === a && (!act || live[i].name === act) && live[i].rel < 0) live[i].rel = 0; }
  function finish(S, now) {
    const i = live.indexOf(S); if (i >= 0) live.splice(i, 1);
    letGo(S, "l"); letGo(S, "r");
    if (S.def.end) S.def.end(S);
    const f = S.o.onEnd; if (f) { S.o.onEnd = null; f(S.a, !!S.whole); }
  }
  // (a new run: nobody is waiting to hear that he has finished)
  function clear(a) { for (let i = live.length - 1; i >= 0; i--) if (!a || live[i].a === a) { const c = live[i].ch; live[i].o.onEnd = null; finish(live[i]); off(c); } }
  // the head and the trunk are leaned on top of what the gait wrote and taken off again before it writes the next
  function off(ch) {
    const L = ch._obL; if (!L) return;
    if (ch.neck) { ch.neck.rotation.x -= L.nx; ch.neck.rotation.y -= L.ny; ch.neck.rotation.z -= L.nz; }
    if (L.by) ch.body.rotation.y -= L.by;
    if (L.bx) ch.body.rotation.x -= L.bx;
    if ((L.by || L.bx) && CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
    L.nx = L.ny = L.nz = L.bx = L.by = 0;
  }
  CBZ.onUpdate(1.02, function () { for (let i = 0; i < live.length; i++) off(live[i].ch); });
  let frame = 0;
  CBZ.onUpdate(92.4, function (dt) {
    frame++;
    if (seen.length && !inHead()) fpClear(true);
    if (!live.length) return;
    const cam = CBZ.player && CBZ.player.pos;
    for (let i = live.length - 1; i >= 0; i--) {
      const S = live[i], a = S.a, ch = S.ch; if (!S) continue;
      if (rig(a) !== ch || a.dead || a.ko > 0 || a.asleep || (a === CBZ.player && a.captureState && a.captureState !== "normal")) { finish(S); continue; }
      if (S.o.keep && S.rel < 0 && !S.o.keep(a)) S.rel = 0;                          // (what he was doing it for is over)
      S.t += dt; S.dt = dt; S.frame = frame;
      if (S.rel < 0) S.w = Math.min(1, S.w + dt / (S.def.in || 0.28));
      else { S.w -= dt / (S.def.out || 0.3); if (S.w <= 0) { finish(S); continue; } }
      // (held by another pair of hands, or lying down: his arms are not his own)
      const held = a._vbS && a._vbS.held, p = posOf(a), near = a === CBZ.player || !cam || (a.group.visible && Math.abs(p.x - cam.x) + Math.abs(p.z - cam.z) < 70);
      if (S.rel < 0) {
        const keep = near && !held ? S.def.step(S, dt) : blind(S, dt);
        if (!keep) { S.rel = 0; S.whole = true; continue; }
      } else if (near && !held) S.def.step(S, 0);
      if (!near || held) continue;
      let L = ch._obL || (ch._obL = { nx: 0, ny: 0, nz: 0, bx: 0, by: 0 }), w = smooth(S.w), W = S.want;
      if (W.bx || W.by) { L.bx += W.bx * w; L.by += W.by * w; ch.body.rotation.x += W.bx * w; ch.body.rotation.y += W.by * w; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch); }
      if (ch.neck) { L.nx += W.nx * w; L.ny += W.ny * w; L.nz += W.nz * w; ch.neck.rotation.x += W.nx * w; ch.neck.rotation.y += W.ny * w; ch.neck.rotation.z += W.nz * w; }
    }
  });
  /* Nobody near enough to see it: the same beats on the clock alone, so the
     radio still keys, the lock still turns and the spray still lands. */
  function blind(S, dt) {
    const o = S.o;
    if (S.name === "mic") { if (!S.keyed && S.t > 0.3) { S.keyed = S.t; if (o.onKey) o.onKey(S.a); } return S.t < 0.3 + (o.secs || 1.2); }
    if (S.name === "keys") { if (!S.turned && S.t > 1.2) { S.turned = true; if (o.onTurn) o.onTurn(S.a); } return S.t < 1.8; }
    if (S.name === "oc") { if (S.t > 0.5 && o.at && o.at(S.aim) !== false && o.onSpray) { S.noz.copy(posOf(S.a)); S.noz.y += 1.3; o.onSpray(S.a, S.noz, S.aim, dt); } if (S.t > 0.5 + (o.secs || 0.8)) { if (o.onDone) o.onDone(S.a); return false; } return true; }
    if (S.name === "burning") return S.t < (o.secs || 6);
    if (S.name === "bag" || S.name === "show" || S.name === "pass") return S.t < 1.5;
    if (S.tk > 0) S.tk = 0;
    return !(o.secs && S.t > o.secs);
  }

  /* ---- THROUGH YOUR OWN EYES ---------------------------------------------------
     First person draws two hands of its own in front of the lens, about twice
     life size and twice as far off (systems/fpsmode.js). The act has already
     been solved on your body; here each hand, and whatever is in it, is carried
     across as it stands. What is done out in the world is seen from the lens as
     it is. What is done against your own chest is seen as if you had tipped your
     head to it (the act's `eye`, radians): the hands come up into the frame, the
     view stays yours. */
  const FPM = new Map(), seen = [], NEAR = 0.06;
  const _vi = new THREE.Matrix4(), _ei = new THREE.Matrix4(), _k = new THREE.Matrix4(), _vq = new THREE.Quaternion(), _eq = new THREE.Quaternion(), _w = new V3();
  const fpq = [new THREE.Quaternion(), new THREE.Quaternion()];
  function fpMat(m) {
    if (Array.isArray(m)) return m.map(fpMat);
    let n = FPM.get(m); if (!n) { n = m.clone(); n.transparent = true; n.depthTest = n.depthWrite = true; FPM.set(m, n); } return n;
  }
  function twinOf(o, mt) {
    const c = o.isMesh ? new THREE.Mesh(o.geometry, mt(o.material)) : new THREE.Group();
    c.position.copy(o.position); c.quaternion.copy(o.quaternion); c.scale.copy(o.scale); c.renderOrder = 1001; c.frustumCulled = false; c.visible = o.visible;
    for (const q of o.children) c.add(twinOf(q, mt)); return c;
  }
  function twin(o) { const T = o.userData.fp || (o.userData.fp = twinOf(o, fpMat)); T.userData.t = frame; if (seen.indexOf(T) < 0) seen.push(T); return T; }
  function fpClear(all) { for (let i = seen.length - 1; i >= 0; i--) if (all || seen[i].userData.t !== frame) { if (seen[i].parent) seen[i].parent.remove(seen[i]); seen.splice(i, 1); } }
  const inHead = () => !!(CBZ.fpsActive && CBZ.fpsActive());
  function fpHands(vmo, T, handR, handL) {
    const cam = CBZ.camera; if (!cam || !vmo || !T || !handR || !handL) return;
    for (let i = 0; i < live.length; i++) {
      const S = live[i]; if (S.a !== CBZ.player) continue;
      const e = S.def.eye, look = typeof e === "function" ? e(S) : e || 0, w = smooth(S.w), ch = S.ch;
      cam.updateMatrixWorld(true); vmo.updateMatrix(); _vi.copy(vmo.matrix).invert(); _vq.copy(vmo.quaternion).invert();
      if (look) {                                                                  // his eyes, his own front, his head tipped by `look`
        _q.setFromEuler(_e.set(0, ch.group.rotation.y + Math.PI, 0)); _q2.setFromEuler(_e.set(-look, 0, 0)); _q.multiply(_q2);
        _ei.compose(cam.getWorldPosition(_w), _q, _s.set(1, 1, 1)).invert();
      } else _ei.copy(cam.matrixWorld).invert();
      _eq.setFromRotationMatrix(_ei);
      for (let k = 0; k < 2; k++) {
        const side = k ? "l" : "r", cap = S.h[side].on ? capOf(ch, side) : null, F = T[k], h = k ? handL : handR; if (!cap) continue;
        cap.updateWorldMatrix(true, false); cap.matrixWorld.decompose(_w, _q, _s);
        const K = h.scale.x / (_s.x || 1); _w.applyMatrix4(_ei); _w.z = Math.min(_w.z, -NEAR); _w.multiplyScalar(K).applyMatrix4(_vi);
        F.x += (_w.x - F.x) * w; F.y += (_w.y - F.y) * w; F.z += (_w.z - F.z) * w; F.vis = true; F.hook = 0; if (w > 0.35) F.curl = S.h[side].pose;
        F.handQ = fpq[k].copy(_vq).multiply(_eq).multiply(_q); F.handW = w;
        for (const o of [S.o3, S.pen]) if (o && o.parent === cap) { const t = twin(o); if (t.parent !== h) h.add(t); t.position.copy(o.position); t.quaternion.copy(o.quaternion); t.scale.copy(o.scale); t.visible = o.visible; }
      }
      // what rides on the body and not in a hand (the clipboard), by the same road
      if (S.board && S.board.parent === ch.body) {
        const o = S.board, t = twin(o), K = handR.scale.x / (upmHand(ch) || 1); o.visible = false; o.updateWorldMatrix(true, false);
        if (t.parent !== vmo) vmo.add(t); _k.makeScale(K, K, K).multiply(_ei).multiply(o.matrixWorld).premultiply(_vi); _k.decompose(t.position, t.quaternion, t.scale); t.visible = look > 0.05;
      }
    }
  }
  function upmHand(ch) { const c = capOf(ch, "r"); if (!c) return 1; c.updateWorldMatrix(true, false); return _s.setFromMatrixScale(c.matrixWorld).x; }
  // fpsmode's one slot for a held thing (systems/helditems.js fpHold): this stands behind it
  let hooked = false;
  function hook() {
    const H = CBZ.heldItem; if (hooked || !H || !H.fpHold) return; hooked = true;
    const was = H.fpHold;
    H.fpHold = function (vmo, T, handR, handL) { const r = was(vmo, T, handR, handL); if (live.length || seen.length) { if (inHead()) fpHands(vmo, T, handR, handL); fpClear(!inHead()); } return r; };
  }
  CBZ.onAlways(3.1, function () { if (!hooked) hook(); });

  CBZ.officerBody = {
    start: start, stop: stop, on: on, arm: arm, clear: clear, live: live, ACTS: ACTS, thing: thing, put: put,
    take: take, give: give, seat: seat, BUILD: BUILD, kit: { geo: geo, merged: merged, box: box, cyl: cyl, vc: vc }, beltPt: beltPt, bp: bp, bd: bd, upm: upm, shoulderY: shoulderY, frontZ: frontZ,
    click: click, hiss: hiss, jingle: jingle, OC_AT: OC_AT,
  };
})();
