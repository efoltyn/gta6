/* ============================================================
   systems/officerkit.js — WHAT AN OFFICER DOES WITH HIS HANDS.

   Five small acts, each a real thing in a real hand, played the same on the
   player (first person and third) and on any officer in the prison:

     radio   the shoulder mic: the off hand comes up to it, the thumb keys it,
             the head tips to it, and it goes back
     write   the ticket book out in the left hand, the pen working down the
             page in the right, the book folded away
     read    a clipboard held up and read off (the roll call)
     spray   the can up at arm's length, a jet of it, and back on the belt
     show    a thing held up between you and the man it came off
     pass    a hand put low between two bodies: one lets go, one closes (the
             giver names opts.item, the taker does not; opts.meet is the point)

     CBZ.officerKit.act(actor, kind, opts) -> handle or null
        opts.secs    how long the working part lasts
        opts.onWork  called once, when the hand is where it does its work
        opts.onDone  called once, after the hand is back (also when cut short)
        opts.item    (show) the item's name
     CBZ.officerKit.busy(actor)   the act he is in the middle of, or null
     CBZ.officerKit.stop(actor)   hand back now
     CBZ.officerKit.mist(x, y, z, dx, dz)   one puff of the jet

   THIRD PERSON writes the arms after every other pose writer (onUpdate 91.7,
   behind the two-person verbs at 91 and the reaches at 91.5) through
   CBZ.charArmTo, so elbows bend the way elbows do. FIRST PERSON is a tenant of
   fpsmode's own hands: CBZ.heldItem.fpHold is the one place a held thing may
   pose them, and this wraps it. No new lights; the props are one merged mesh
   each; the jet is one pooled Points.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate) return;

  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const smooth = (v) => { v = clamp01(v); return v * v * (3 - 2 * v); };

  // up = the hand on its way there, work = doing it, down = on its way back
  const KIND = {
    radio: { up: 0.34, work: 1.3, down: 0.36, hands: "l", prop: "mic" },
    write: { up: 0.46, work: 2.0, down: 0.42, hands: "lr", prop: "pad", prop2: "pen" },
    read:  { up: 0.5, work: 6, down: 0.5, hands: "l", prop: "board" },
    spray: { up: 0.22, work: 0.75, down: 0.4, hands: "r", prop: "can" },
    show:  { up: 0.3, work: 1.6, down: 0.4, hands: "r", prop: "item" },
    pass:  { up: 0.42, work: 0.5, down: 0.5, hands: "r", prop: "item" },
  };
  const acts = [];

  /* ---------------- the things ---------------- */
  let MAT = null;
  function mat() { return MAT || (MAT = new THREE.MeshLambertMaterial({ vertexColors: true })); }
  function merge(parts) {
    let n = 0;
    const flat = parts.map(function (p) { const g = p[0].index ? p[0].toNonIndexed() : p[0]; n += g.attributes.position.count; return [g, new THREE.Color(p[1])]; });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    let o = 0;
    for (const f of flat) {
      const c = f[0].attributes.position.count;
      pos.set(f[0].attributes.position.array.subarray(0, c * 3), o * 3);
      nor.set(f[0].attributes.normal.array.subarray(0, c * 3), o * 3);
      for (let i = 0; i < c; i++) { col[(o + i) * 3] = f[1].r; col[(o + i) * 3 + 1] = f[1].g; col[(o + i) * 3 + 2] = f[1].b; }
      o += c;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  }
  const box = (x, y, z, w, h, d) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const cyl = (x, y, z, r, h, s) => new THREE.CylinderGeometry(r, r, h, s || 12).translate(x, y, z);
  const GEO = {};
  /* Every prop is authored in the HAND's frame at life size (wrist origin,
     fingers -Z, palm -Y, thumb -X on the right hand), centred on where the
     hand holds it, so one seat works in both views. */
  function geo(name) {
    if (GEO[name]) return GEO[name];
    if (name === "mic") {
      // a speaker mic: the body, the grille bars, the key on its side, the lead
      const P = [[box(0, 0, 0, 0.058, 0.024, 0.074), 0x17181b], [box(0, 0.0135, -0.012, 0.042, 0.003, 0.036), 0x2b2d31],
        [box(-0.031, 0, 0.004, 0.005, 0.014, 0.034), 0x3b3e44]];
      for (let i = 0; i < 4; i++) P.push([box(0, 0.0152, -0.024 + i * 0.008, 0.036, 0.0012, 0.0022), 0x0c0d0f]);
      for (let i = 0; i < 7; i++) P.push([new THREE.TorusGeometry(0.0075, 0.0022, 5, 9).rotateX(0.35).translate(0.012 * Math.sin(i * 0.5), -0.004 - i * 0.004, 0.044 + i * 0.0105), 0x131416]);
      GEO[name] = merge(P);
    } else if (name === "pad") {
      // the ticket book: cover folded back under, white top sheet, ruled lines
      const P = [[box(0, -0.003, 0, 0.092, 0.004, 0.165), 0x23262b], [box(0, 0.002, 0.004, 0.086, 0.006, 0.150), 0xe9e4d2],
        [box(0, 0.004, -0.074, 0.092, 0.008, 0.014), 0x7a2620]];
      for (let i = 0; i < 9; i++) P.push([box(-0.004, 0.0053, -0.052 + i * 0.0145, 0.068, 0.0004, 0.0011), 0x8da0b4]);
      GEO[name] = merge(P);
    } else if (name === "board") {
      const P = [[box(0, -0.003, 0, 0.228, 0.005, 0.318), 0x6d4a2c], [box(0, 0.001, 0.008, 0.212, 0.003, 0.276), 0xeeeadd],
        [box(0, 0.006, -0.142, 0.112, 0.012, 0.022), 0x9aa3ad], [cyl(0, 0.014, -0.150, 0.004, 0.1, 8).rotateZ(0), 0x9aa3ad]];
      for (let i = 0; i < 14; i++) { P.push([box(-0.03, 0.0032, -0.1 + i * 0.017, 0.1 - (i % 3) * 0.016, 0.0004, 0.0032), 0x3a3f46]); P.push([box(0.075, 0.0032, -0.1 + i * 0.017, 0.022, 0.0004, 0.0032), 0x3a3f46]); }
      GEO[name] = merge(P);
    } else if (name === "pen") {
      GEO[name] = merge([[cyl(0, 0, 0, 0.0042, 0.118, 8), 0x1b2440], [cyl(0, -0.063, 0, 0.002, 0.012, 6), 0xb7bcc2], [cyl(0, 0.05, 0, 0.0048, 0.03, 8), 0x10141f]]);
    } else if (name === "can") {
      // an issue canister: black body, a band, the flip-top, its axis across the grip
      const g = [[cyl(0, 0, 0, 0.0185, 0.112, 16), 0x1a1c1f], [cyl(0, 0.012, 0, 0.0189, 0.034, 16), 0xb8461c], [cyl(0, 0.064, 0, 0.014, 0.018, 14), 0x0f1012],
        [box(0, 0.077, 0.004, 0.016, 0.012, 0.03), 0x24262a], [cyl(0, 0.069, -0.0145, 0.003, 0.006, 8), 0xc9ced3]];
      GEO[name] = merge(g).rotateZ(Math.PI / 2);          // its top is at the thumb (-X)
    } else return null;
    return GEO[name];
  }
  // a found thing, in the hand: the item's own model
  const itemCache = new Map();
  function itemMesh(name) {
    let m = itemCache.get(name);
    if (m) return m;
    const R = CBZ.shiftRoom;
    if (/^block keys$/i.test(name) && R && R.mesh && R.mesh.keys) { m = copyOf(R.mesh.keys); m.visible = true; }      // the very ring off the hook
    else try { m = CBZ.itemAssetPickup ? CBZ.itemAssetPickup(name, { item: name }, {}) : null; } catch (e) { m = null; }
    if (!m) m = new THREE.Mesh(box(0, 0, 0, 0.05, 0.02, 0.12), mat());
    const B = new THREE.Box3().setFromObject(m), S = new THREE.Vector3(), C = new THREE.Vector3();
    B.getSize(S); B.getCenter(C);
    const g = new THREE.Group(), big = Math.max(S.x, S.y, S.z) || 0.1;
    m.position.sub(C);
    g.add(m);
    g.scale.setScalar(Math.min(1, 0.2 / big));
    // the long side runs across the palm, out past the thumb
    if (S.y >= S.x && S.y >= S.z) g.rotation.z = Math.PI / 2; else if (S.z >= S.x) g.rotation.y = Math.PI / 2;
    const outer = new THREE.Group(); outer.add(g);
    itemCache.set(name, outer);
    return outer;
  }
  function copyOf(src) {                                 // meshes share geometry and material
    const c = src.isMesh ? new THREE.Mesh(src.geometry, src.material) : new THREE.Group();
    c.position.copy(src.position); c.quaternion.copy(src.quaternion); c.scale.copy(src.scale); c.castShadow = false;
    for (const k of src.children) c.add(copyOf(k));
    return c;
  }
  function makeProp(kind, item) { return kind === "item" ? copyOf(itemMesh(item)) : new THREE.Mesh(geo(kind), mat()); }

  // where each prop sits in the hand (right-hand frame; x mirrors on the left)
  const SEAT = {
    mic: { pose: "hold022", at: [0, -0.034, -0.076], ry: 0 },
    pad: { pose: "relaxed", at: [0, -0.036, -0.092], ry: 0, flip: true },
    board: { pose: "relaxed", at: [0, -0.034, -0.12], ry: 0, flip: true },
    pen: { pose: "card", at: [-0.030, -0.030, -0.104], rx: 0.75, rz: -0.35 },
    can: { pose: "hold022", at: [-0.012, -0.034, -0.082] },
    item: { pose: "card", at: [-0.028, -0.028, -0.112] },
  };
  function seat(prop, hand, kind, side) {
    const s = SEAT[kind];
    if (prop.parent !== hand) hand.add(prop);
    prop.position.set(s.at[0] * (side < 0 ? -1 : 1), s.at[1], s.at[2]);
    prop.rotation.set(s.rx || 0, s.ry || 0, (s.rz || 0) * (side < 0 ? -1 : 1));
    // the page faces out of the palm
    if (s.flip) prop.rotateZ(Math.PI);
    if (kind === "can" && side > 0) prop.rotation.set(0, 0, 0);
  }

  /* ---------------- the clock ---------------- */
  function rigOf(a) { return a === CBZ.player || (a && a.isPlayer) ? CBZ.playerChar : (a && (a.char || a.ch)); }
  function posOf(a) { return a === CBZ.player ? CBZ.player.pos : (a.group ? a.group.position : a.pos); }
  function of(a) { for (let i = 0; i < acts.length; i++) if (acts[i].a === a) return acts[i]; return null; }
  function gone(a) { return !a || a.dead || (a.ko || 0) > 0; }

  function act(a, kind, opts) {
    const K = KIND[kind];
    opts = opts || {};
    if (!K || !a || gone(a)) { if (opts.onWork) opts.onWork(); if (opts.onDone) opts.onDone(false); return null; }
    const was = of(a);
    if (was) drop(was, true);
    const pl = a === CBZ.player;
    if (pl && CBZ.playerArmed && CBZ.playerArmed() && CBZ.playerHolster) { try { CBZ.playerHolster(true); } catch (e) {} }
    const h = { a: a, k: kind, K: K, o: opts, t: 0, up: K.up, work: opts.secs > 0 ? opts.secs : K.work, down: K.down,
      worked: false, done: false, w: 0, ph: 0, ch: rigOf(a), props: null, fpProps: null, seed: (CBZ.now || 0) % 7 };
    acts.push(h);
    if (kind === "write" || kind === "read") sfxAt(a, "paper", 0.5); else if (kind !== "show" && kind !== "pass") sfxAt(a, "cloth", 0.4);
    return h;
  }
  function sfxAt(a, name, vol) {
    if (a === CBZ.player) { if (CBZ.sfx) CBZ.sfx(name, { volume: vol }); }
    else if (CBZ.worldSfx) { const p = posOf(a); CBZ.worldSfx(name, p.x, p.z, { ref: 5, volume: vol }); }
  }
  function hideProps(list) { if (list) for (const p of list) if (p && p.parent) p.parent.remove(p); }
  function drop(h, cut) {
    if (h.done) return;
    h.done = true;
    const i = acts.indexOf(h); if (i >= 0) acts.splice(i, 1);
    hideProps(h.props); hideProps(h.fpProps);
    const ch = h.ch;
    if (ch && ch.setHandPose) for (const s of h.K.hands) ch.setHandPose(s, "relaxed");
    if (ch && ch.neck && ch.neck.userData && ch._okTilt) { ch.neck.userData.tiltX = 0; ch.neck.userData.tiltZ = 0; ch._okTilt = false; }
    if (!h.worked && !cut) { h.worked = true; if (h.o.onWork) h.o.onWork(); }
    if (h.o.onDone) h.o.onDone(!cut);
  }

  CBZ.onUpdate(40.2, function (dt) {
    for (let i = acts.length - 1; i >= 0; i--) {
      const h = acts[i];
      if (gone(h.a) || (h.a === CBZ.player && CBZ.player.captureState && CBZ.player.captureState !== "normal")) { drop(h, true); continue; }
      h.t += dt;
      const T = h.up + h.work;
      h.w = h.t < h.up ? smooth(h.t / h.up) : h.t < T ? 1 : 1 - smooth((h.t - T) / h.down);
      h.ph = clamp01((h.t - h.up) / h.work);
      if (!h.worked && h.t >= h.up) {
        h.worked = true;
        if (h.k === "radio") sfxAt(h.a, "click", 0.7);
        if (h.o.onWork) h.o.onWork();
      }
      if (h.k === "write" && h.w === 1 && ((h.t * 3) | 0) !== h._s) { h._s = (h.t * 3) | 0; if (h._s % 2) sfxAt(h.a, "paper", 0.16); }
      if (h.k === "spray" && h.t >= h.up && h.t < T) jet(h, dt);
      if (h.t >= T + h.down) drop(h, false);
    }
    mistStep(dt);
  });

  /* ---------------- third person ---------------- */
  const _p = new THREE.Vector3(), _q = new THREE.Vector3();
  function bodyPoint(h, fwd, left, up, out) {
    const ch = h.ch, p = posOf(h.a), yaw = ch.group.rotation.y, s = Math.sin(yaw), c = Math.cos(yaw);
    // the rig faces +z; its own left is +x
    return out.set(p.x + s * fwd + c * left, (p.y || 0) + up * (h.hk || 1), p.z + c * fwd - s * left);
  }
  function arm(ch, pt, side, w, pose) {
    if (!CBZ.charArmTo) return;
    try { CBZ.charArmTo(ch, pt, side, w); } catch (e) {}
    if (ch.setHandPose) ch.setHandPose(side, w > 0.4 ? pose : "relaxed");
  }
  function tilt(ch, x, z) { const u = ch.neck && ch.neck.userData; if (!u) return; u.tiltX = x; u.tiltZ = z; ch._okTilt = true; }
  function capOf(ch, side) { const P = ch.parts && (side === "l" ? ch.parts.la : ch.parts.ra); return P && P.userData && P.userData.cap; }
  function wearProps(h) {
    const ch = h.ch, K = h.K;
    if (h.props) return;
    h.props = [];
    const put = function (kind, side) {
      const cap = capOf(ch, side); if (!cap || !kind) return;
      const m = makeProp(kind, h.o.item);
      seat(m, cap, kind, side === "l" ? -1 : 1);
      h.props.push(m);
    };
    if (K.prop !== "item" || h.o.item) put(K.prop, K.hands[0]);
    if (K.prop2) put(K.prop2, "r");
  }
  function poseTP(h) {
    const ch = h.ch, w = h.w;
    if (!ch || !ch.group || !ch.parts) return;
    // (a taller or shorter officer reaches from his own shoulder)
    if (h.hk == null) { let B = null; try { B = CBZ.verbs && CBZ.verbs.body ? CBZ.verbs.body(h.a) : null; } catch (e) {} h.hk = B && B.shoulderY ? B.shoulderY / 1.36 : 1; }
    ch.group.updateMatrixWorld(true);
    const wob = Math.sin((h.t + h.seed) * 2.1);
    if (h.k === "radio") {
      arm(ch, bodyPoint(h, 0.17, 0.155, 1.335 + 0.004 * wob, _p), "l", w, "hold022");
      tilt(ch, 0.12 * w, 0.17 * w);
    } else if (h.k === "write") {
      const line = h.ph * 6, u = (line % 1), row = Math.floor(line) / 6;
      arm(ch, bodyPoint(h, 0.32, 0.075, 1.055, _p), "l", w, "relaxed");
      arm(ch, bodyPoint(h, 0.335 - row * 0.05, -0.035 + 0.06 * (1 - u) - 0.03 + 0.004 * Math.sin(h.t * 31), 1.13 + 0.004 * Math.sin(h.t * 23), _q), "r", w, "card");
      tilt(ch, 0.38 * w, 0);
    } else if (h.k === "read") {
      arm(ch, bodyPoint(h, 0.33, 0.07, 1.09 + 0.004 * wob, _p), "l", w, "relaxed");
      // down to the page, up at the men
      const look = smooth((Math.sin((h.t + h.seed) * 1.15) + 0.45) * 1.4);
      tilt(ch, (0.08 + 0.3 * look) * w, 0);
    } else if (h.k === "spray") {
      const kick = Math.sin(h.t * 46) * 0.003 * (h.ph > 0 && h.ph < 1 ? 1 : 0);
      arm(ch, bodyPoint(h, 0.56, -0.07, 1.37 + kick, _p), "r", w, "hold022");
      // the free arm half up: he keeps the man off
      arm(ch, bodyPoint(h, 0.30, 0.20, 1.14, _q), "l", w * 0.85, "open");
    } else if (h.k === "show") {
      arm(ch, bodyPoint(h, 0.37, -0.13, 1.27 + 0.01 * wob, _p), "r", w, "card");
      tilt(ch, 0.12 * w, 0);
    } else if (h.k === "pass") {
      // low, at the belt, on the side away from the officers; the giver's hand
      // opens half way through and his comes back empty
      const m = h.o.meet, give = !!h.o.item;
      if (m) _p.set(m.x, (posOf(h.a).y || 0) + 0.93, m.z); else bodyPoint(h, 0.34, -0.04, 0.93, _p);
      arm(ch, _p, "r", w, give && h.ph > 0.5 ? "open" : "card");
      if (give && h.ph > 0.55 && h.props && h.props.length) { hideProps(h.props); h.props.length = 0; }
      // neither of them looks at it
      if (ch.neck && ch.neck.userData) { ch.neck.userData.tiltX = -0.04 * w; ch._okTilt = true; }
    }
  }
  function fpNow() { return !!(CBZ.fpsActive && CBZ.fpsActive()); }
  CBZ.onUpdate(91.7, function () {
    for (let i = 0; i < acts.length; i++) {
      const h = acts[i];
      if (!h.ch || (h.a === CBZ.player && fpNow())) { hideProps(h.props); h.props = null; continue; }
      if (h.w > 0.35 && h.ph < 1) wearProps(h); else if (h.t > h.up + h.work && h.w <= 0.35) { hideProps(h.props); h.props = []; }
      poseTP(h);
    }
  });

  /* ---------------- first person ---------------- */
  const REST = { r: [0.30, -0.52, 0.14], l: [-0.30, -0.52, 0.14] };
  const _E = new THREE.Euler(), _QA = new THREE.Quaternion(), _QB = new THREE.Quaternion();
  // one hand: where it is, and its frame (Euler of the hand: fingers -Z, palm -Y)
  function fpHand(T, side, w, x, y, z, ex, ey, ez, pose) {
    const R = REST[side];
    T.vis = true; T.hook = 0; T.curl = pose;
    T.x = R[0] + (x - R[0]) * w; T.y = R[1] + (y - R[1]) * w; T.z = R[2] + (z - R[2]) * w;
    T.roll = 0; T.bend = 0;
    const Q = side === "l" ? _QB : _QA;
    Q.setFromEuler(_E.set(ex, ey, ez));
    T.handQ = Q; T.handW = 1;
  }
  function fpAct(vm, fistT, handR, handL) {
    const h = of(CBZ.player);
    if (!h || !vm || !fistT || !handR || !handL) { if (h && h.fpProps) { hideProps(h.fpProps); h.fpProps = null; } return; }
    const K = h.K, w = h.w, L = fistT[1], R = fistT[0], wob = Math.sin((CBZ.now || 0) * 0.0021) * 0.004;
    if (!h.fpProps) {
      h.fpProps = [];
      const put = function (kind, side) {
        const m = makeProp(kind, h.o.item);
        m.traverse(function (o) {
          o.renderOrder = 1001; o.frustumCulled = false;
          if (o.material && !o.material._okFp) { const n = o.material.clone(); n.transparent = true; n._okFp = true; o.material = n; }
        });
        seat(m, side === "l" ? handL : handR, kind, side === "l" ? -1 : 1);
        h.fpProps.push(m);
      };
      put(K.prop, K.hands[0]);
      if (K.prop2) put(K.prop2, "r");
    }
    if (h.k === "radio") fpHand(L, "l", w, -0.155, -0.165 + wob, 0.02, 0.95, -0.45, 0.55, "hold022");
    else if (h.k === "write") {
      const line = h.ph * 6, u = line % 1, row = Math.floor(line) / 6;
      fpHand(L, "l", w, -0.075, -0.225 + wob, 0.09, 0.62, -0.18, Math.PI, "relaxed");
      fpHand(R, "r", w, 0.055 - 0.05 * (1 - u) + 0.05, -0.135 - row * 0.03 + 0.003 * Math.sin(h.t * 29), 0.06 + 0.002 * Math.sin(h.t * 37), -0.35, 0.55, 0.25, "card");
    } else if (h.k === "read") fpHand(L, "l", w, -0.05, -0.25 + wob, 0.08, 0.7, -0.1, Math.PI, "relaxed");
    else if (h.k === "spray") {
      const kick = h.ph > 0 && h.ph < 1 ? Math.sin(h.t * 46) * 0.003 : 0;
      fpHand(R, "r", w, 0.085, -0.15 + kick, -0.20, 0.10, 0.10, -1.45, "hold022");
      fpHand(L, "l", w * 0.8, -0.20, -0.20, -0.02, 0.5, -0.2, 0.2, "open");
    } else if (h.k === "show") fpHand(R, "r", w, 0.075, -0.13 + wob, -0.08, 0.55, 0.45, -0.6, "card");
  }
  function hookHands() {
    const H = CBZ.heldItem;
    if (!H || !H.fpHold || H._officer) return !!(H && H._officer);
    const prev = H.fpHold;
    H._officer = true;
    H.fpHold = function (vm, fistT, handR, handL) {
      const r = prev(vm, fistT, handR, handL);
      if (acts.length) fpAct(vm, fistT, handR, handL);
      return r;
    };
    return true;
  }
  CBZ.onAlways(3.1, function () { if (!hookHands.ok) hookHands.ok = hookHands(); });

  /* ---------------- the jet ----------------
     A cone stream: fast, narrow for two metres, then it hangs and drifts. */
  const N = 90;
  let PTS = null, pv = null, life = null, head = 0, live = 0;
  function points() {
    if (PTS) return PTS;
    const cv = document.createElement("canvas"); cv.width = cv.height = 32;
    const x = cv.getContext("2d"), gr = x.createRadialGradient(16, 16, 1, 16, 16, 15);
    gr.addColorStop(0, "rgba(255,255,255,0.9)"); gr.addColorStop(0.45, "rgba(255,255,255,0.4)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3).fill(-999), 3));
    PTS = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.24, map: new THREE.CanvasTexture(cv), color: 0xe2a56a, transparent: true, opacity: 0.34, depthWrite: false }));
    PTS.frustumCulled = false; PTS.visible = false; PTS.userData.mover = true;
    pv = new Float32Array(N * 3); life = new Float32Array(N);
    CBZ.scene.add(PTS);
    return PTS;
  }
  function mist(x, y, z, dx, dz, dy) {
    const P = points(), a = P.geometry.attributes.position.array, i = head; head = (head + 1) % N;
    const s = 6.2 + Math.random() * 1.6;
    a[i * 3] = x; a[i * 3 + 1] = y; a[i * 3 + 2] = z;
    pv[i * 3] = dx * s + (Math.random() - 0.5) * 1.1; pv[i * 3 + 1] = (dy || 0) * s + (Math.random() - 0.5) * 0.7; pv[i * 3 + 2] = dz * s + (Math.random() - 0.5) * 1.1;
    life[i] = 0.9 + Math.random() * 0.9; live = Math.max(live, 1.9); P.visible = true;
  }
  function mistStep(dt) {
    if (!(live > 0)) return;
    live -= dt;
    const a = PTS.geometry.attributes.position.array, drag = Math.exp(-3.6 * dt);
    for (let i = 0; i < N; i++) {
      if (!(life[i] > 0)) continue;
      life[i] -= dt;
      if (life[i] <= 0) { a[i * 3 + 1] = -999; continue; }
      pv[i * 3] *= drag; pv[i * 3 + 1] = pv[i * 3 + 1] * drag - 0.25 * dt; pv[i * 3 + 2] *= drag;
      a[i * 3] += pv[i * 3] * dt; a[i * 3 + 1] += pv[i * 3 + 1] * dt; a[i * 3 + 2] += pv[i * 3 + 2] * dt;
    }
    PTS.geometry.attributes.position.needsUpdate = true;
    PTS.material.opacity = 0.34 * clamp01(live / 0.7);
    if (live <= 0) PTS.visible = false;
  }
  const _d = new THREE.Vector3();
  function jet(h, dt) {
    if (!h._hiss) { h._hiss = true; sfxAt(h.a, "steam", 0.8); }
    h._n = (h._n || 0) + dt * 70;
    const pl = h.a === CBZ.player;
    if (pl && fpNow() && CBZ.camera) { CBZ.camera.getWorldDirection(_d); CBZ.camera.getWorldPosition(_p); _p.addScaledVector(_d, 0.62); _p.y -= 0.12; }
    else { const y = h.ch.group.rotation.y; _d.set(Math.sin(y), 0, Math.cos(y)); bodyPoint(h, 0.66, -0.07, 1.42, _p); }
    while (h._n >= 1) { h._n -= 1; mist(_p.x, _p.y, _p.z, _d.x, _d.z, _d.y); }
  }

  CBZ.officerKit = {
    act: act, mist: mist,
    busy: function (a) { const h = of(a || CBZ.player); return h ? h.k : null; },
    stop: function (a) { const h = of(a || CBZ.player); if (h) drop(h, true); },
    clear: function () { while (acts.length) drop(acts[0], true); },
    audit: function () { return acts.map(function (h) { return { k: h.k, t: +h.t.toFixed(2), w: +h.w.toFixed(2), player: h.a === CBZ.player }; }); },
  };
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { CBZ.officerKit.clear(); });

  /* ---------------- bodies this game's men wear ----------------
     sprayed: doubled over, both hands at his eyes, rocking. */
  const damp = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt));
  const PS = CBZ.charPoses || (CBZ.charPoses = {});
  function two(ch, dt, lx, lz, rx, rz, el, er, r) {
    const p = ch.parts || {}, J = ch.low || {};
    if (p.la) { p.la.rotation.x = damp(p.la.rotation.x, lx, r, dt); p.la.rotation.z = damp(p.la.rotation.z, lz, r, dt); }
    if (p.ra) { p.ra.rotation.x = damp(p.ra.rotation.x, rx, r, dt); p.ra.rotation.z = damp(p.ra.rotation.z, rz, r, dt); }
    if (J.la) J.la.rotation.x = damp(J.la.rotation.x, Math.min(0, el), r, dt);
    if (J.ra) J.ra.rotation.x = damp(J.ra.rotation.x, Math.min(0, er), r, dt);
  }
  PS.sprayed = function (ch, dt) {
    const b = (ch.breath || 0) * 2.4, s = Math.sin(b);
    two(ch, dt, -1.62 + 0.10 * s, -0.34, -1.55 - 0.10 * s, 0.34, -2.15, -2.2, 13);
    if (ch.body) { ch.lean = damp(ch.lean || 0, 0.46 + 0.07 * s, 9, dt); ch.body.rotation.x = ch.lean; ch.sway = damp(ch.sway || 0, 0.07 * Math.sin(b * 0.53), 6, dt); ch.body.rotation.z = ch.sway; }
    if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x, 0.34, 9, dt);
  };
  // hands on the back of his head, elbows out: found with something on him
  PS.headHands = function (ch, dt) {
    const s = Math.sin((ch.breath || 0) * 1.1);
    two(ch, dt, -2.28, 0.78 + 0.02 * s, -2.28, -0.78 - 0.02 * s, -2.0, -2.0, 8);
    if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x, 0.2, 6, dt);
  };
  // down behind something, small, listening
  PS.layLow = function (ch, dt) {
    const s = Math.sin((ch.breath || 0) * 1.6);
    two(ch, dt, -0.72 + 0.02 * s, -0.12, -0.80, 0.14, -1.2, -0.9, 7);
    if (ch.body) { ch.lean = damp(ch.lean || 0, 0.42, 6, dt); ch.body.rotation.x = ch.lean; }
    if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x, -0.26, 6, dt);
  };
  PS.layLow.crouch = true;                 // his legs fold under him (character.js reads it)
  // winded: hands on his knees, back heaving
  PS.spent = function (ch, dt) {
    const s = Math.sin((ch.breath || 0) * 3.4);
    two(ch, dt, -0.92, 0.10, -0.92, -0.10, -0.12, -0.12, 9);
    if (ch.body) { ch.lean = damp(ch.lean || 0, 0.78 + 0.05 * s, 8, dt); ch.body.rotation.x = ch.lean; }
    if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x, -0.22, 7, dt);
  };
  // the huddle: shoulders in, chin down, hands low in front of him
  PS.huddle = function (ch, dt) {
    const s = Math.sin((ch.breath || 0) * 0.9 + (ch.phase || 0));
    two(ch, dt, -0.34 + 0.03 * s, -0.16, -0.40 - 0.03 * s, 0.18, -1.02, -1.12, 6);
    if (ch.body) { ch.lean = damp(ch.lean || 0, 0.13, 5, dt); ch.body.rotation.x = ch.lean; }
    if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x, 0.16, 5, dt);
  };
})();
