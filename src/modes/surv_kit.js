/* ============================================================
   modes/surv_kit.js: CBZ.survKit, WHAT PEOPLE KEEP FOR A BAD NIGHT.

   People who live where the sea comes in keep a box by the front door. Two
   dozen houses on this island have one: a lidded chest against the wall, and
   in it whatever that household thought of (the same box holds the same
   things every match). You lift the lid, and the things are lying in it.

     extinguisher   in both hands: pull the pin, squeeze. It takes a storey
                    that has only just caught back to a smoulder
                    (wildfire.drench, the same as the engine's hose), or a car,
                    and it is empty in a quarter of a minute.
     crowbar        a slab two people lift, you lift alone.
     first aid      two rolls of gauze and a splint.
     water          three swallows. You get thirsty: you hear it in your
                    breath and you do not get it back as fast.
     blanket        round your shoulders against the cold, or round his.
     life jacket    holds your mouth out of the water.
     dust mask      ash and smoke, about a fifth of it gets through.

   What goes in a hand goes through systems/helditems.js (one use input, both
   views, its picture on the bar). What is worn is worn and is seen.

   API: has(kind) · spend(woundKind) · drank(k) · soften(dmg, cause) ·
        cells(held) · boxes
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, C = CBZ && CBZ.survCrew;
  if (!C) return;
  const g = CBZ.game, clamp = C.clamp, smooth = C.smooth, P = () => CBZ.player;
  const PHONE = CBZ.deviceClass === "phone";
  const h01 = (a, b, s) => CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5;
  const sfx = (n, o) => { if (CBZ.sfx) CBZ.sfx(n, o); };
  const K = CBZ.survKit = { boxes: [], dry: 0 };
  // what is on him
  const on = { ext: 0, bar: false, sips: 0, splints: 0, blanket: false, jacket: false, mask: false };
  const CHARGE = 15;                                               // seconds of powder

  /* ---- the things --------------------------------------------------------------------
     Built once each, held and lying in the box alike. y up, the grip at the origin. */
  const SHAPE = {
    extinguisher(B) {
      B.cyl(0.068, 0.34, 0, -0.27, 0, 0xb3161b); B.ball(0.068, 0, -0.10, 0, 0xb3161b, 0.45); B.cyl(0.070, 0.02, 0, -0.44, 0, 0x2a2a2a);
      B.cyl(0.022, 0.05, 0, -0.06, 0, 0x1d1f22); B.box(0.026, 0.014, 0.15, 0, 0, 0.02, 0x1d1f22); B.box(0.024, 0.010, 0.15, 0, 0.035, 0.025, 0x1d1f22, -0.16);
      B.box(0.070, 0.13, 0.004, 0, -0.27, 0.068, 0xf2efe6); B.cyl(0.016, 0.012, 0.030, -0.05, 0.02, 0xe9e2c8, 0, 0, Math.PI / 2);
    },
    // its hose, clipped down its side; and out in front of him, the horn in his other hand
    hose(B) { B.rod(0.010, 0.02, -0.065, 0, 0.078, -0.105, 0.012, 0x17181a); B.rod(0.010, 0.078, -0.105, 0.012, 0.080, -0.30, 0.016, 0x17181a); B.rod(0.014, 0.080, -0.30, 0.016, 0.080, -0.38, 0.018, 0x101113); },
    horn(B) {
      const L = [[0.02, -0.065, 0], [0.070, -0.105, 0.030], [0.115, -0.120, 0.095], [0.150, -0.090, 0.165], [0.165, -0.040, 0.225], [0.168, -0.005, 0.265]];
      for (let i = 1; i < L.length; i++) B.rod(0.010, ...L[i - 1], ...L[i], 0x17181a);
      B.rod(0.0145, 0.168, -0.005, 0.265, 0.170, 0.012, 0.375, 0x101113); B.rod(0.021, 0.170, 0.012, 0.375, 0.171, 0.018, 0.415, 0x101113);
    },
    crowbar(B) {
      const s = 0x20567a; B.rod(0.011, 0, 0, -0.20, 0, 0, 0.32, s); B.rod(0.011, 0, 0, 0.32, 0, 0.035, 0.365, s); B.rod(0.011, 0, 0.035, 0.365, 0, 0.085, 0.36, s);
      B.box(0.030, 0.050, 0.008, 0, 0.108, 0.352, 0x9aa2a8, 0.2); B.box(0.026, 0.008, 0.055, 0, -0.004, -0.225, 0x9aa2a8, 0.18);
    },
    water(B) {
      B.cyl(0.034, 0.15, 0, -0.02, 0, 0xb9d6e4); B.cyl(0.0345, 0.055, 0, -0.01, 0, 0x2d6fb0); B.ball(0.034, 0, 0.055, 0, 0xb9d6e4, 0.8); B.cyl(0.013, 0.030, 0, 0.088, 0, 0xf2f2ee);
      B.cyl(0.0355, 0.006, 0, -0.06, 0, 0xa7c8d8); B.cyl(0.0355, 0.006, 0, -0.08, 0, 0xa7c8d8);
    },
    firstaid(B) {
      B.box(0.27, 0.085, 0.19, 0, 0.0425, 0, 0x1f7a45); B.box(0.276, 0.006, 0.196, 0, 0.05, 0, 0x185f36); B.box(0.075, 0.003, 0.024, 0, 0.0865, 0, 0xf5f3ec); B.box(0.024, 0.0032, 0.075, 0, 0.0865, 0, 0xf5f3ec);
      B.box(0.075, 0.012, 0.012, 0, 0.055, 0.100, 0x14311f);
    },
    blanket(B) { for (let i = 0; i < 3; i++) B.box(0.34 - i * 0.012, 0.030, 0.24 - i * 0.010, 0, 0.015 + i * 0.031, 0, i & 1 ? 0x5a2f2a : 0x6d675b, 0, 0.02 * i); },
    jacket(B) {
      for (const s of [-1, 1]) { B.box(0.15, 0.06, 0.34, s * 0.085, 0.03, 0.02, 0xe8641b); B.box(0.152, 0.014, 0.036, s * 0.085, 0.056, 0.05, 0x23262a); B.box(0.050, 0.004, 0.10, s * 0.085, 0.062, -0.06, 0xeef0ea); }
      B.box(0.32, 0.05, 0.07, 0, 0.03, -0.18, 0xe8641b); B.box(0.05, 0.016, 0.040, 0, 0.060, 0.05, 0x111214);
    },
    mask(B) { B.ball(0.062, 0, 0.026, 0, 0xf0eee6, 0.62); B.cyl(0.063, 0.008, 0, 0.012, 0, 0xe0ddd2); B.box(0.030, 0.004, 0.018, 0, 0.066, 0.004, 0x9fb7c4); B.rod(0.003, -0.06, 0.012, 0, 0.06, 0.004, 0.075, 0xd8b13a); },
  };
  const GEO = {};
  function thing(kind) { if (!GEO[kind]) { const B = C.build(); SHAPE[kind](B); GEO[kind] = B.geo(); GEO[kind]._shared = true; } const m = new THREE.Mesh(GEO[kind], C.mat()); m.castShadow = false; return m; }
  const held = (kind) => { const o = new THREE.Group(); o.add(thing(kind)); return o; };

  /* ---- the boxes ----------------------------------------------------------------------- */
  const W = 1.06, D = 0.50, H = 0.50, T = 0.030, PAINT = [0x57707c, 0x7a6146, 0x66735a, 0x8a8478];
  // what is in this one: two or three things, by the house
  function contents(b) {
    const k = (s) => h01(Math.round(b.x * 3), Math.round(b.z * 3), s), sea = C.arena().center ? Math.hypot(b.x - C.arena().center.x, b.z - C.arena().center.z) : 0;
    const L = [["firstaid", 0.62 * k(0xa1) + 0.16], ["water", 0.60 * k(0xa2) + 0.16], ["extinguisher", 0.74 * k(0xa3) + 0.08], ["crowbar", 0.70 * k(0xa4) + 0.05], ["blanket", 0.60 * k(0xa5) + 0.06], ["mask", 0.62 * k(0xa6) + 0.06], ["jacket", 0.52 * k(0xa7) + (sea > 170 ? 0.35 : 0.02)]];
    L.sort((a, q) => q[1] - a[1]);
    const n = 2 + (k(0xa8) > 0.45 ? 1 : 0), out = [];
    for (let i = 0; i < n; i++) out.push(L[i][0]);
    // the long and tall things at the back of the box, not on top of the small ones
    return out;
  }
  const _near = [];
  function clearSpot(x, z, ax, az, y, own) {                        // (ax, az) = its half extents
    if (C.wet(x, z) > 0.05) return false;
    const gy = C.ground(x, z); if (Math.abs(gy - y) > 0.30) return false;
    for (const s of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) if (Math.abs(C.ground(x + ax * s[0], z + az * s[1]) - gy) > 0.10) return false;
    const L = (C.arena() && C.arena().fragile) || [];
    for (const q of L) if (q !== own && Math.abs(q.x - x) < q.w / 2 + 1.4 && Math.abs(q.z - z) < q.d / 2 + 1.4) return false;
    const beds = CBZ.islandDressing && CBZ.islandDressing.current && CBZ.islandDressing.current.beds || [];      // (nor in the flowers under the windows)
    for (const q of beds) if (Math.abs(q[0] - x) < q[2] + ax + 0.15 && Math.abs(q[1] - z) < q[3] + az + 0.15) return false;
    const cols = CBZ.queryCollidersNear ? CBZ.queryCollidersNear(x, z, 1.4, _near) : [];
    for (const c of cols) {
      if (!c || (c.y0 != null && (c.y0 > gy + 1.3 || c.y1 < gy + 0.04))) continue;
      if (c.minX < x + ax - 0.02 && c.maxX > x - ax + 0.02 && c.minZ < z + az - 0.02 && c.maxZ > z - az + 0.02) return false;
    }
    return true;
  }
  function site(b) {
    const yaw = b.rotY || 0, c = Math.cos(yaw), s = Math.sin(yaw), lw = b.lw || b.w, ld = b.ld || b.d, y = b.gy != null ? b.gy : C.ground(b.x, b.z);
    const cx = b.ox != null ? b.ox : b.x, cz = b.oz != null ? b.oz : b.z, off = D / 2 + 0.05;
    // beside the front door either side, then round the corner of the house. [lx, lz, which way it opens]
    const TRY = [[2.3, -ld / 2 - off, Math.PI], [-2.3, -ld / 2 - off, Math.PI], [3.1, -ld / 2 - off, Math.PI], [-3.1, -ld / 2 - off, Math.PI], [lw / 2 + off, -ld / 2 + 1.3, Math.PI / 2], [-lw / 2 - off, -ld / 2 + 1.3, -Math.PI / 2], [lw / 2 + off, 0.6, Math.PI / 2], [-lw / 2 - off, 0.6, -Math.PI / 2]];
    const first = h01(Math.round(b.x), Math.round(b.z), 0xb7) > 0.5 ? 1 : 0;
    for (let i = 0; i < TRY.length; i++) {
      const q = TRY[i ^ first]; if (Math.abs(q[0]) > lw / 2 + off + 0.01 || (Math.abs(q[2]) === Math.PI && Math.abs(q[0]) + W / 2 > lw / 2 - 0.1)) continue;
      const x = cx + q[0] * c + q[1] * s, z = cz - q[0] * s + q[1] * c, h = yaw + q[2], along = Math.abs(Math.cos(h)) > 0.7;
      if (Math.abs(Math.sin(2 * h)) > 0.2) continue;          // (a house at an odd angle: its box would not stand against the wall)
      // (and room to stand in front of it, not a hedge or the garden wall)
      const fx = x + Math.sin(h) * 0.72, fz = z + Math.cos(h) * 0.72;
      if (clearSpot(x, z, along ? W / 2 : D / 2, along ? D / 2 : W / 2, y, b) && clearSpot(fx, fz, 0.36, 0.36, y, b)) return { x, z, h, y: C.ground(x, z), along };
    }
    return null;
  }
  let base = [], lids = [];
  function shell(i) {
    if (base[i]) return;
    const c = PAINT[i], d = 0x2a2723, B = C.build();
    B.box(W, T, D, 0, T / 2 + 0.03, 0, c); B.box(W, H - T, T, 0, 0.03 + H / 2, D / 2 - T / 2, c); B.box(W, H - T, T, 0, 0.03 + H / 2, -D / 2 + T / 2, c);
    for (const s of [-1, 1]) { B.box(T, H - T, D - 2 * T, s * (W / 2 - T / 2), 0.03 + H / 2, 0, c); B.box(0.10, 0.05, 0.06, s * (W / 2 - 0.12), 0.025, D / 2 - 0.05, d); B.box(0.10, 0.05, 0.06, s * (W / 2 - 0.12), 0.025, -D / 2 + 0.05, d); B.box(0.015, 0.03, 0.14, s * (W / 2 + 0.010), 0.36, 0, d); }
    for (let k = 1; k < 4; k++) B.box(W - 0.02, 0.006, 0.004, 0, 0.03 + H * k / 4, D / 2 + 0.001, 0x3a3a36);            // the seams of the boards
    B.box(0.05, 0.05, 0.010, 0, 0.47, D / 2 + 0.004, 0x8d8f90);
    // the weather radio, hung by its strap on the end of it (modes/surv_warn.js talks out of these)
    const rx = -W / 2 - 0.052; B.box(0.055, 0.12, 0.18, rx, 0.33, 0.02, 0x2b3033); B.cyl(0.040, 0.006, rx - 0.028, 0.33, 0.055, 0x15181a, 0, 0, Math.PI / 2); B.box(0.006, 0.05, 0.05, rx - 0.028, 0.345, -0.03, 0xc9c4a0); B.box(0.008, 0.014, 0.014, rx - 0.028, 0.30, -0.03, 0xd2451e);
    B.rod(0.0035, rx, 0.38, -0.06, rx - 0.05, 0.66, -0.12, 0xb9bec0); B.rod(0.006, rx, 0.39, 0.08, rx + 0.02, 0.44, 0.02, 0x5a4a34); B.rod(0.006, rx, 0.39, -0.04, rx + 0.02, 0.44, 0.02, 0x5a4a34);
    base[i] = B.geo(); base[i]._shared = true;
    const L = C.build();                                            // the lid, from its hinge
    L.box(W + 0.03, 0.028, D + 0.04, 0, 0.014, D / 2 + 0.01, c); L.box(W + 0.03, 0.035, 0.012, 0, -0.004, D + 0.024, c); L.box(0.045, 0.06, 0.012, 0, -0.014, D + 0.034, 0x8d8f90);
    for (const s of [-1, 1]) L.box(0.05, 0.006, D * 0.7, s * 0.34, 0.030, D / 2, d);
    lids[i] = L.geo(); lids[i]._shared = true;
  }
  function put(A) {
    const R = A._survBoxes = [], L = A.fragile || [], n = PHONE ? 14 : 24, cand = [];
    for (const b of L) if (b && !b.fallen && b.w < 19 && b.d < 19 && (b.storeys || 1) <= 4 && b.kind !== "church" && b.kind !== "school") cand.push(b);
    cand.sort((a, b) => h01(Math.round(a.x), Math.round(a.z), 0xc3) - h01(Math.round(b.x), Math.round(b.z), 0xc3));
    for (const b of cand) {
      if (R.length >= n) break;
      if (R.some((q) => Math.hypot(q.x - b.x, q.z - b.z) < 22)) continue;
      const s = site(b); if (!s) continue;
      const v = Math.floor(h01(Math.round(b.x), Math.round(b.z), 0xc9) * PAINT.length) % PAINT.length; shell(v);
      const G = new THREE.Group(); G.position.set(s.x, s.y - 0.01, s.z); G.rotation.y = s.h; G.name = "storm-box";
      const m = new THREE.Mesh(base[v], C.mat()), l = new THREE.Mesh(lids[v], C.mat()); m.castShadow = true; m.receiveShadow = true; l.castShadow = true;
      l.position.set(0, 0.03 + H, -D / 2 - 0.01); G.add(m); G.add(l); A.root.add(G);
      const ax = s.along ? W / 2 : D / 2, az = s.along ? D / 2 : W / 2;
      const col = { minX: s.x - ax, maxX: s.x + ax, minZ: s.z - az, maxZ: s.z + az, y0: s.y, y1: s.y + 0.55 };
      R.push({ x: s.x, z: s.z, y: s.y, h: s.h, b, G, lid: l, col, kinds: contents(b), items: null, open: 0, want: 0, gone: false });
    }
    return R;
  }
  const SLOT = [-0.34, 0.02, 0.36];
  function fill(q) {                                                    // what is lying in it (made the first time it is opened)
    if (q.items) return;
    q.items = q.kinds.map((k, i) => {
      const m = thing(k); m.position.set(SLOT[i], 0.07, 0);
      if (k === "extinguisher") { m.rotation.set(Math.PI / 2, 0, 0.12); m.position.set(SLOT[i], 0.145, 0.24); }
      else if (k === "crowbar") { m.rotation.set(0, Math.PI / 2 - 0.35, Math.PI / 2); m.position.set(SLOT[i] * 0.45, 0.09, -0.10); }
      else if (k === "water") { m.rotation.set(Math.PI / 2, 0, 0.5); m.position.y = 0.105; }
      else if (k === "mask") m.position.y = 0.075; else m.rotation.y = 0.2 - 0.16 * i;
      q.G.add(m); return { kind: k, m, i };
    });
  }

  /* ---- on him ------------------------------------------------------------------------------ */
  let mask = null;
  function dress() {
    const ch = CBZ.playerChar; if (!ch) return;
    P()._lifeJacket = on.jacket; P()._dustMask = on.mask;
    const WK = CBZ.wornKit;
    if (WK) {
      if (!WK.KINDS.lifevest && WK.KINDS.hivest) WK.KINDS.lifevest = { build(M, B) {     // the vest, in foam: thicker, orange, its bands kept
        const n0 = M.p.length; WK.KINDS.hivest.build(M, B);
        for (let i = n0; i < M.p.length; i += 3) { const r = Math.hypot(M.p[i], M.p[i + 2]) || 1, k = 1 + 0.045 / r; M.p[i] *= k; M.p[i + 2] *= k; const light = Math.min(M.c[i], M.c[i + 1], M.c[i + 2]) > 0.7; if (!light) { M.c[i] = 0.91; M.c[i + 1] = 0.39; M.c[i + 2] = 0.10; } }
      } };
      const kind = [on.jacket && "lifevest", on.blanket && "blanket"].filter(Boolean).join("+");
      if (kind) { WK.wear(ch, kind); K.worn = kind; } else if (K.worn) { WK.wear(ch, null); K.worn = null; }
    }
    if (on.mask && ch.neck) {
      if (!mask) { const hs = 0.6, B = C.build(); B.ball(0.135, 0, 0, 0, 0xf0eee6, 0.92); B.box(0.07, 0.008, 0.05, 0, 0.115, 0.045, 0x9fb7c4, 0.6); for (const s of [-1, 1]) { B.rod(0.006, s * 0.12, 0.04, 0.01, s * 0.312, 0.10, -0.26, 0xd8b13a); B.rod(0.006, s * 0.12, -0.04, 0, s * 0.300, -0.03, -0.24, 0xd8b13a); } mask = B.mesh(false); mask.userData.hs = hs; }
      const hs = (ch.profile && ch.profile.headSize) || 0.6; mask.scale.setScalar(hs / 0.6); mask.position.set(0, hs * 0.15, hs * 0.40);
      if (mask.parent !== ch.neck) ch.neck.add(mask); mask.visible = true;
    } else if (mask) mask.visible = false;
  }
  function strip() { on.ext = on.sips = on.splints = 0; on.bar = on.blanket = on.jacket = on.mask = false; K.want = null; if (P()) dress(); }

  /* ---- lifting the lid, taking a thing out ------------------------------------------------------ */
  let at = null, pick = null, act = null;
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _d = new THREE.Vector3(), _c = new THREE.Vector3(), pt = { x: 0, y: 0, z: 0 };
  function free() { const p = P(); return p && !p.dead && !p._doorArc && !p.driving && !p._swim && g.state === "playing" && !act && !(CBZ.verbs && CBZ.verbs.sessionOf && CBZ.verbs.sessionOf(p)) && !(CBZ.survAid && CBZ.survAid.busy && CBZ.survAid.busy()); }
  CBZ.survKitOpen = function () {
    if (!free() || !at || at.want) return false;
    act = { q: at, kind: "lid", t: 0, dur: 0.75 }; return true;
  };
  CBZ.survKitTake = function () {
    if (!free() || !at || !pick || at.open < 0.9) return false;
    act = { q: at, kind: "take", it: pick, t: 0, dur: 1.0 }; return true;
  };
  const LABEL = { extinguisher: "Take extinguisher", crowbar: "Take crowbar", water: "Take water", firstaid: "Take first aid", blanket: "Take blanket", jacket: "Put on life jacket", mask: "Put on mask" };
  const useless = (k) => k === "extinguisher" ? on.ext > CHARGE * 0.97 : k === "crowbar" ? on.bar : k === "water" ? on.sips >= 6 : k === "blanket" ? on.blanket : k === "jacket" ? on.jacket : k === "mask" ? on.mask : false;
  function give(k) {
    const V = CBZ.vitals, HI = CBZ.heldItem;
    if (k === "extinguisher") { on.ext = CHARGE; on.pin = true; } else if (k === "crowbar") on.bar = true; else if (k === "water") on.sips += 3;
    else if (k === "firstaid") { if (V && V.giveBandage) V.giveBandage(2); on.splints++; }
    else { on[k] = true; dress(); }
    if (HI && HI.select && (k === "extinguisher" || k === "crowbar" || k === "water")) { if (HI.current() !== k) HI.select(k); K.want = k; }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  function actTick(dt) {
    const p = P(), q = act.q, was = act.t;
    if (!p || p.dead || p._swim || q.gone || Math.hypot(p.pos.x - q.x, p.pos.z - q.z) > 1.9 || (CBZ.body && CBZ.body.busy && CBZ.body.busy(C.playerActor()))) {
      if (act.it && act.got && !act.done) give(act.it.kind);
      if (act.it && act.m && act.m.parent) act.m.parent.remove(act.m);
      act = null; return;
    }
    act.t += dt;
    if (act.kind === "lid") {
      if (was < 0.26 && act.t >= 0.26) { q.want = 1; fill(q); if (CBZ.sfxAt) CBZ.sfxAt("door_open", q.x, q.z, { volume: 0.45, pitch: 1.5 }); }
    } else {
      if (!act.got && act.t > 0.40) {                                       // his fingers are on it: it comes with them
        act.got = true; const so = CBZ.playerChar.sockets && CBZ.playerChar.sockets.rightHand;
        q.G.remove(act.it.m); q.items.splice(q.items.indexOf(act.it), 1); if (pick === act.it) pick = null;
        if (so) { act.m = act.it.m; act.m.position.set(0, -0.04, 0.02); act.m.rotation.set(0, 0, 0); so.add(act.m); act.m.updateMatrix(); }
        sfx(act.it.kind === "crowbar" || act.it.kind === "extinguisher" ? "metal_hit" : "cloth", { volume: 0.25, pitch: 1.2 });
      }
      if (!act.done && act.t > act.dur - 0.12) { act.done = true; if (act.m && act.m.parent) act.m.parent.remove(act.m); give(act.it.kind); sfx(act.it.kind === "jacket" || act.it.kind === "blanket" ? "cloth" : "equip", { volume: 0.35 }); }
    }
    if (act.t >= act.dur) act = null;
  }
  // his hands, in the third person (the first person has its own)
  function actLate() {
    if (!act || (CBZ.fps && CBZ.fps.active)) return;
    const ch = CBZ.playerChar, p = P(), q = act.q; if (!ch) return;
    const yaw = ch.group.rotation.y, u = act.t / act.dur, fx = Math.sin(q.h), fz = Math.cos(q.h), low = Math.sin(Math.PI * clamp(act.kind === "lid" ? u : act.t / 0.8, 0, 1));
    ch.body.rotation.x += 0.52 * low; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch); ch.group.updateMatrixWorld(true);
    if (act.kind === "lid") {                                              // the front edge of it, and up with it
      const a = smooth(q.open) * 1.62, r = D + 0.03, k = Math.min(1, act.t / 0.2) * (1 - smooth((u - 0.8) / 0.2));
      const l = Math.cos(a) * r - D / 2, y = q.y + H + 0.03 + Math.sin(a) * r;
      _v.set(q.x + fx * l + fz * 0.12, y, q.z + fz * l - fx * 0.12); C.reach(ch, _v, "r", k);
      _v.set(q.x + fx * l - fz * 0.12, y, q.z + fz * l + fx * 0.12); C.reach(ch, _v, "l", k);
    } else {
      const k = smooth(act.t / 0.38) * (1 - smooth((act.t - 0.42) / 0.45)), sx = Math.sin(yaw), sz = Math.cos(yaw);
      _w.set(p.pos.x + sx * 0.32 - sz * 0.18, p.pos.y + 1.14, p.pos.z + sz * 0.32 + sx * 0.18);
      const lx = SLOT[act.it.i]; _v.set(q.x + fz * lx, q.y + 0.18, q.z - fx * lx).lerp(_w, 1 - k);
      if (act.got && (act.it.kind === "jacket" || act.it.kind === "blanket" || act.it.kind === "mask")) {         // up over his head and on
        const n = smooth((act.t - 0.62) / 0.3); if (CBZ.verbs && CBZ.verbs.contactPoint && CBZ.verbs.contactPoint(ch, act.it.kind === "mask" ? "jaw" : "chestL", _w)) _v.lerp(_w, n);
      }
      C.reach(ch, _v, "r", Math.min(1, act.t / 0.15) * (1 - smooth((u - 0.88) / 0.12)));
      if (ch.setHandPose) ch.setHandPose("r", act.t > 0.36 ? "grip" : "relaxed");
      // the other hand on the rim, his weight on it
      _v.set(q.x + fx * D / 2 - fz * 0.36, q.y + H + 0.02, q.z + fz * D / 2 + fx * 0.36); C.reach(ch, _v, "l", low);
    }
  }

  /* ---- in his hands ----------------------------------------------------------------------------------- */
  const spray = { on: false, t: 0, pin: 0, tick: 0, w: null, k: 0 };
  // where it comes out and which way: what he is looking at
  function muzzle() {
    const cam = CBZ.camera, p = P(); cam.getWorldDirection(_d);
    if (CBZ.fps && CBZ.fps.active) { cam.getWorldPosition(_c); _v.copy(_c).addScaledVector(_d, 0.55); _v.y -= 0.22; }
    else { const y = CBZ.playerChar.group.rotation.y, fx = Math.sin(y), fz = Math.cos(y); _v.set(p.pos.x + fx * 0.62 + fz * 0.05, p.pos.y + 1.08, p.pos.z + fz * 0.62 - fx * 0.05); if (_d.x * fx + _d.z * fz < 0.2) _d.set(fx, clamp(_d.y, -0.6, 0.6), fz).normalize(); }
  }
  function sprayTick(dt) {
    const H2 = CBZ.heldItem, p = P(), out = !(H2 && H2.current() === "extinguisher") || p.dead || p.driving || p._swim;
    if (out) spray.on = false;
    if (spray.on && on.pin) { spray.pin += dt; if (spray.pin > 0.42) { on.pin = false; sfx("click", { volume: 0.6 }); } }
    const live = spray.on && !on.pin && on.ext > 0;
    spray.k += clamp((live ? 1 : 0) - spray.k, -dt * 6, dt * 5);
    if (!live) { if (spray.w && spray.k <= 0.01) { spray.w.stop(); spray.w = null; } else if (spray.w) spray.w.set(p.pos.x, p.pos.z, spray.k * 0.5); return; }
    if (!spray.w) spray.w = C.wail("spray"); spray.w.set(p.pos.x, p.pos.z, 0.62);
    on.ext = Math.max(0, on.ext - dt); if (on.ext <= 0) { spray.on = false; sfx("empty", { volume: 0.4 }); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); }
    // the kick of it, a little, in his arms
    if (CBZ.shake && (spray.shk = (spray.shk || 0) - dt) <= 0) { spray.shk = 0.12; CBZ.shake(0.03); }
    muzzle();
    spray.t -= dt;
    if (spray.t <= 0) {
      spray.t = PHONE ? 0.07 : 0.045;
      C.puff("dust", { x: _v.x, y: _v.y, z: _v.z, n: 2, r: 0.04, vx: _d.x * 11, vy: _d.y * 11 + 0.3, vz: _d.z * 11, vr: 1.1, life: 0.75, lifeR: 0.25, size: 0.12, grow: 1.5, tone: 0, drag: 1.4 });
    }
    spray.tick -= dt;
    if (spray.tick <= 0 && CBZ.wildfire && CBZ.wildfire.drench) {
      spray.tick = 0.2;
      // on to the nearest thing alight in front of the horn, or the floor there
      const L = CBZ.wildfire.sources() || []; let bx = _v.x + _d.x * 3.6, bz = _v.z + _d.z * 3.6, bd = 5.2;
      for (const s of L) {
        let x = s.x, z = s.z; if (s.b) { x = clamp(_v.x + _d.x * 2, s.b.x - s.b.w / 2, s.b.x + s.b.w / 2); z = clamp(_v.z + _d.z * 2, s.b.z - s.b.d / 2, s.b.z + s.b.d / 2); }
        const dx = x - _v.x, dz = z - _v.z, d = Math.hypot(dx, dz), m = Math.hypot(_d.x, _d.z) || 1;
        if (d < bd && (d < 0.8 || (dx * _d.x + dz * _d.z) / (d * m) > 0.72)) { bd = d; bx = x; bz = z; }
      }
      const was = spray.left || 0; spray.left = CBZ.wildfire.drench(bx, bz, 1.6, 0.42);
      if (was > 0 && spray.left === 0) C.puff("smoke", { x: bx, y: _v.y, z: bz, n: PHONE ? 4 : 8, r: 0.8, vy: 1.8, vr: 0.7, life: 2.8, size: 0.6, grow: 2.8, tone: 0.1, temp: 0.5 });
      // and nobody stands in front of it for long
      for (const b of C.near(_v.x + _d.x * 2, _v.z + _d.z * 2, 1.5, C.idle, _near2)) { if (b._coughed > CBZ.now) continue; b._coughed = (CBZ.now || 0) + 4000; if (CBZ.cough) CBZ.cough(0.5, !!(b.char && b.char.female), 3); if (b.target) { b.target.set(b.pos.x + _d.x * 7, 0, b.pos.z + _d.z * 7); b.state = "wander"; b.pause = 0; } }
    }
  }
  const _near2 = [];
  const sip = { on: false, t: 0, n: 0, k: 0 };
  function sipTick(dt) {
    const H2 = CBZ.heldItem, p = P(), ok = H2 && H2.current() === "water" && on.sips > 0 && !p.dead && !p._swim;
    // a swallow once it is begun is finished
    if (sip.t > 0) { sip.t += dt; if (sip.t > 0.62 && !sip.got) { sip.got = true; on.sips--; K.drank(0.36); sfx("splash", { volume: 0.07, pitch: 1.9 }); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); } if (sip.t > 1.25) { sip.t = 0; sip.got = false; } }
    else if (sip.on && ok) { sip.t = 0.001; sip.got = false; }
    sip.k = sip.t > 0 ? smooth(sip.t / 0.42) * (1 - smooth((sip.t - 0.85) / 0.38)) : 0;
  }
  /* where he has it: metres to his left, up from his feet and ahead of him, turned with him */
  const _hq = new THREE.Quaternion(), _hx = new THREE.Vector3(), UPY = new THREE.Vector3(0, 1, 0), XAX = new THREE.Vector3(1, 0, 0), _tq = new THREE.Quaternion();
  function before(ch, x, y, z, pitch) {
    const p = P(); _hq.setFromAxisAngle(UPY, ch.group.rotation.y); _hx.set(x, y, z).applyQuaternion(_hq).add(p.pos);
    return { x: _hx.clone(), q: _hq.clone().multiply(_tq.setFromAxisAngle(XAX, pitch || 0)) };
  }
  // a hand on a point of it (the thing's own metres; the way its back looks and its fingers go in his own frame)
  function on2(W, at, n, f, e, pose, give) {
    const v = (a) => new THREE.Vector3(a[0], a[1], a[2]).applyQuaternion(_hq);
    return { p: new THREE.Vector3(at[0], at[1], at[2]).applyQuaternion(W.q).add(W.x), n: v(n), f: v(f), e: v(e), pose, give: give || 1 };
  }
  function define() {
    const HI = CBZ.heldItem; if (!HI || !HI.define) return; const F = CBZ.fpHands, hook = (r) => (F && F.hookPose ? F.hookPose(r / 0.98) : "grip"), wrap = (r) => (F && F.holdPose ? F.holdPose("hold", r / 0.98) : "grip");
    HI.define("extinguisher", {
      build() { const o = held("extinguisher"); o.userData.hose = thing("hose"); o.userData.horn = thing("horn"); o.userData.horn.visible = false; o.add(o.userData.hose, o.userData.horn); return o; },
      have: () => g.mode === "survival" && on.ext > 0,
      hold: { kg: 5, how: "hang", grip: [0, 0.006, 0.02], r: 0.0125, up: [0, 1, 0], long: [0, 0, 1], box: [0.15, 0.47, 0.17], mid: [0, -0.215, 0.01] },
      use(d) { spray.on = d && on.ext > 0; if (d) spray.pin = 0; return true; },
      // at his side by its handle; used, up before him, that hand on the levers and the horn in the other
      tick(ch, o, H, dt, seen) {
        const k = smooth(clamp(H.aim = clamp((H.aim || 0) + (spray.on || spray.k > 0.02 ? dt * 4.5 : -dt * 3.2), 0, 1), 0, 1)); o.userData.horn.visible = k > 0.3; o.userData.hose.visible = !(k > 0.3);
        if (k <= 0) { if (H.near) CBZ.carry.toward(ch, o, null); return; }
        const j = spray.k * 0.004 * Math.sin(performance.now() * 0.05), pull = on.pin ? Math.sin(clamp(spray.pin / 0.42, 0, 1) * Math.PI) : 0, W = before(ch, -0.180, 1.03 + j, 0.25, -0.10);
        CBZ.carry.toward(ch, o, { how: "hang", side: "r", x: W.x, q: W.q,
          ra: on2(W, [0, 0.012, 0.0], [-0.42, 0.86, 0.28], [0.62, -0.34, 0.70], [-0.30, 0.10, -0.95], hook(0.013), 1.0),
          la: on2(W, pull > 0.02 ? [0.05 * pull, 0.03, 0.03] : [0.169, 0.004, 0.32], [0.30, -0.78, 0.55], [-0.90, 0.10, 0.42], [0.62, -0.30, -0.72], wrap(0.015), 1.1) }, k, !seen);
      },
    });
    HI.define("crowbar", {
      build: () => (CBZ.handTools ? CBZ.handTools.lying("crowbar") : held("crowbar")), have: () => g.mode === "survival" && on.bar,
      hold: { kg: 2.2, how: "hang", grip: [0, 0.0095, -0.02], r: 0.0095, up: [0, 1, 0], long: [0, 0, 1], box: [0.03, 0.08, 0.62], mid: [0, 0.03, 0] },
      use(d) { return !!(d && CBZ.survLife && CBZ.survLife.lift()); },      // under the slab with it, if there is one
    });
    HI.define("water", {
      build: () => (CBZ.carry && CBZ.carry.model("waterbottle")) || held("water"), have: () => g.mode === "survival" && (on.sips > 0 || sip.t > 0),
      use(d) { sip.on = d; return true; },
      // to his mouth, its base up as it empties, his head a little back
      tick(ch, o, H, dt, seen) {
        const k = sip.k; if (k <= 0.001 || !CBZ.charMouthAt) { if (H.near) CBZ.carry.toward(ch, o, null); return; }
        const tip = 0.35 + 0.45 * (1 - on.sips / 3); if (ch.neck && seen) { ch.neck.rotation.x = -0.26 * k; ch.neck.updateMatrix(); }
        _hq.setFromAxisAngle(UPY, ch.group.rotation.y); CBZ.charMouthAt(ch, _w); ch.body.localToWorld(_w);
        const W = { q: _hq.clone().multiply(_tq.setFromAxisAngle(XAX, -(Math.PI / 2 + tip))), x: null }; W.x = _w.clone().sub(_hx.set(0, 0.207, 0).applyQuaternion(W.q));
        CBZ.carry.toward(ch, o, { how: "neck", side: "r", x: W.x, q: W.q, la: null, ra: on2(W, [0, 0.080, 0], [-0.94, -0.10, 0.32], [0.30, 0.92, -0.25], [-0.40, -0.90, 0.10], wrap(0.033), 1.0) }, k, !seen);
      },
    });
  }
  // the thing he had in his hand before he put it down to help somebody is back in it after
  function keep() {
    const H2 = CBZ.heldItem; if (!H2) return;
    const c = H2.current(), A = CBZ.survAid;
    if (c === "extinguisher" || c === "crowbar" || c === "water") { K.want = c; K.away = 0; return; }
    if (!K.want) return;
    if (c || P().dead) { K.want = null; return; }
    if (A && A.busy && A.busy()) { K.away = 1; return; }
    if (K.away) { K.away = 0; if (K.has(K.want)) H2.select(K.want); } else K.want = null;
  }

  /* ---- thirst: it is in his breath before it is anywhere else ------------------------------------------- */
  let br = 0, inh = false;
  function thirst(dt) {
    const p = P(), D2 = CBZ.disasters, id = D2 && D2.state && D2.state() === "active" ? D2.currentId() : "";
    const hot = id === "wildfire" || id === "volcano" ? 1.8 : 1;
    K.dry = Math.min(1, K.dry + dt / 430 * (p.sprint ? 2.2 : 1) * hot);
    const k = clamp((K.dry - 0.55) / 0.45, 0, 1); if (k <= 0) return;
    if (!p.sprint && p.stamina != null) p.stamina = Math.max(CBZ.SURV.staminaMax * 0.1, p.stamina - CBZ.SURV.staminaRegen * 0.55 * k * dt);
    br -= dt; if (br <= 0 && CBZ.breath) { inh = !inh; br = (inh ? 1.0 : 1.5) - 0.3 * k; CBZ.breath((0.05 + 0.16 * k) * (p.sprint ? 1.6 : 1), inh); }
  }
  K.drank = function (k) { K.dry = Math.max(0, K.dry - k * 1.1); const p = P(); if (p && p.stamina != null) p.stamina = Math.min(CBZ.SURV.staminaMax, p.stamina + CBZ.SURV.staminaMax * 0.2 * k); };

  /* ---- what the rest of the game asks ----------------------------------------------------------------------- */
  K.has = (k) => k === "crowbar" ? on.bar : k === "extinguisher" ? on.ext > 0 : k === "water" ? on.sips > 0 : !!on[k];
  K.spend = function (wound) {
    const V = CBZ.vitals;
    if (wound === "bleed") { if (V && V.bandages && V.bandages() > 0) { V.giveBandage(-1); return true; } return false; }
    if (wound === "leg") { if (on.splints > 0) { on.splints--; return true; } return false; }
    if (wound === "cold") { if (on.blanket) { on.blanket = false; dress(); return true; } return false; }
    return true;                                                          // (hands on a chest want nothing but hands)
  };
  K.soften = function (dmg, cause) {
    const s = String(cause || "");
    if (on.mask && /ash|smoke|chok|fume/i.test(s)) return dmg * 0.22;
    if (on.blanket && /cold|froz|freez|exposure|blizzard/i.test(s)) return dmg * 0.4;
    return dmg;
  };
  const cell = { extinguisher: { kind: "throwable", item: "Extinguisher", held: "extinguisher", count: 1 }, crowbar: { kind: "throwable", item: "Crowbar", held: "crowbar", count: 1 }, water: { kind: "throwable", item: "Water", held: "water", count: 1 } }, CELLS = [];
  K.cells = function (h) {
    CELLS.length = 0;
    for (const k in cell) if (K.has(k)) { const c = cell[k]; c.active = h === k; c.count = k === "water" ? on.sips : 1; CELLS.push(c); }
    return CELLS;
  };

  /* ---- the clock --------------------------------------------------------------------------------------------------- */
  C.onMatch(function (A) {
    if (act && act.m && act.m.parent) act.m.parent.remove(act.m); act = null; at = pick = null; spray.on = false; if (spray.w) { spray.w.stop(); spray.w = null; } sip.on = false; sip.t = 0; sip.k = 0;
    strip(); K.dry = 0.1; define();
    const R = A._survBoxes || put(A); K.boxes = R;
    for (const q of R) {
      if (q.items) for (const it of q.items) if (it.m.parent) it.m.parent.remove(it.m);
      q.items = null; q.open = q.want = 0; q.lid.rotation.x = 0; q.gone = !!q.b.fallen; q.G.visible = !q.gone;
      if (q.in) { CBZ.colliderRemove && CBZ.colliderRemove(q.col); q.in = false; }
      if (!q.gone && CBZ.colliderAdd) { CBZ.colliderAdd(q.col); q.in = true; }
    }
  });
  let scan = 0;
  CBZ.onUpdate(24.5, function (dt) {
    if (!C.on()) return;
    const p = P(); if (!p) return;
    if ((scan -= dt) <= 0) {
      scan = 0.25; at = null; let bd = 1.55;
      for (const q of K.boxes) {
        // the house came down on it
        if (!q.gone && q.b.fallen) { q.gone = true; q.G.visible = false; if (q.in && CBZ.colliderRemove) { CBZ.colliderRemove(q.col); q.in = false; } }
        const d = Math.hypot(q.x - p.pos.x, q.z - p.pos.z);
        if (!q.gone) q.G.visible = d < (PHONE ? 55 : 90);
        if (q.items) for (const it of q.items) it.m.visible = d < 22;
        if (!q.gone && d < bd && Math.abs(p.pos.y - q.y) < 1) { bd = d; at = q; }
      }
    }
    for (const q of K.boxes) if (q.open !== q.want) {                       // quick at first, then it leans back on the wall
      q.open = clamp(q.open + dt * 2.4, 0, 1); q.lid.rotation.x = -1.62 * smooth(q.open);
      if (q.open >= 1 && CBZ.sfxAt) CBZ.sfxAt("land", q.x, q.z, { volume: 0.25, pitch: 1.4 });
    }
    if (p.dead) return;
    if (act) actTick(dt);
    if (g.state !== "playing") return;
    sprayTick(dt); sipTick(dt); keep(); thirst(dt);
    if (p._lifeJacket !== on.jacket || p._dustMask !== on.mask || (on.mask && mask && CBZ.playerChar && mask.parent !== CBZ.playerChar.neck)) dress();
    // the button: the lid, then whatever you are looking at in it
    const PP = CBZ.prisonPrompt; pick = null; if (!at || !PP || !free()) return;
    const d = Math.hypot(at.x - p.pos.x, at.z - p.pos.z);
    if (!at.want) { pt.x = at.x; pt.y = at.y + 0.55; pt.z = at.z; PP("surv-box", "@survKitOpen", "Open", { at: pt, key: "E", bind: true, d2: d * d }); return; }
    if (at.open < 0.9 || !at.items || !at.items.length) return;
    CBZ.camera.getWorldDirection(_d); CBZ.camera.getWorldPosition(_c); let best = -2;
    for (const it of at.items) {
      if (useless(it.kind)) continue;
      it.m.getWorldPosition(_v); _v.sub(_c).normalize(); const k = _v.dot(_d); if (k > best) { best = k; pick = it; }
    }
    if (pick) { pick.m.getWorldPosition(_v); pt.x = _v.x; pt.y = _v.y + 0.16; pt.z = _v.z; PP("surv-box", "@survKitTake", LABEL[pick.kind], { at: pt, key: "E", bind: true, d2: d * d }); }
  });
  C.late(function () { if (act) actLate(); });
  // out of this game with somebody's life jacket on is no good either
  let was = false;
  CBZ.onAlways && CBZ.onAlways(52.3, function () { const now = C.on(); if (was && !now) { strip(); if (spray.w) { spray.w.stop(); spray.w = null; } const V = CBZ.heldItem; if (V && K.cells().length === 0 && ["extinguisher", "crowbar", "water"].indexOf(V.current()) >= 0) V.clear(); } was = now; });
})();
