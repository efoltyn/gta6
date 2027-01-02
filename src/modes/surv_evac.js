/* ============================================================
   modes/surv_evac.js: CBZ.survEvac, THE BOAT.

   There was one way off this island and it was to outlive everybody on it.
   After the second disaster somebody on the mainland answers. The people at
   the camp talk about it, the radios carry it, and in the next quiet spell a
   coast guard boat comes in past the breakwater, along the end of the cargo
   pier, and puts a plank across.

   SHE HAS EIGHT PLACES AND SHE WILL NOT WAIT. The hurt walk down first (and
   whoever is nearest), the deckhand gives each of them his hand across, and
   when the eighth is aboard, or the sky starts again, she lets go her lines,
   goes astern off the pier, swings, and is gone. Take a place and it is yours
   and not somebody else's: get off again and it is theirs. Nobody holds the
   boat for you. Two disasters later she tries once more, for as long as there
   is anybody left to fetch.

   Going out past the light with you aboard IS an ending: the card says who
   got off with you and what became of the ones you put back on their feet.
   Being the last one standing is still the other one.

   THE BOAT is world/water_hulls.js's fourteen-metre patrol hull with its gun
   taken off, on this sea's own height, trailing its own wake. Her two hands
   belong to her and not to the hundred. Everybody on her is stood or sat in
   the boat's own frame, every frame.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, C = CBZ && CBZ.survCrew;
  if (!C) return;
  const g = CBZ.game, clamp = C.clamp, smooth = C.smooth, MV = () => CBZ.moves, surv = () => CBZ.surv;
  const DECK = 1.1, EVERY = 2;
  // eight places in her own frame (x to her left, z to the bow): four seats, two lockers, two standing. h = which way they face.
  const PLACE = [
    { x: -0.82, z: -2.45, h: Math.PI / 2, sit: 0.45 }, { x: -0.82, z: -3.60, h: Math.PI / 2, sit: 0.45 }, { x: 0.82, z: -3.60, h: -Math.PI / 2, sit: 0.45 }, { x: 0.82, z: -2.45, h: -Math.PI / 2, sit: 0.45 },
    { x: -1.10, z: -5.30, h: 0, sit: 0.53 }, { x: 1.10, z: -5.30, h: 0, sit: 0.53 }, { x: -1.22, z: -1.36, h: -Math.PI / 2, sit: 0 }, { x: 0, z: -4.75, h: Math.PI, sit: 0 },
  ];
  const GATE = { x: 1.18, z: -1.36 };                              // the gap in her port rail
  const E = CBZ.survEvac = { st: "none", t: 0, riders: [], next: EVERY, called: false, trips: 0, safe: 0, safeYours: 0, rescued: false, places: PLACE.length, x: 0, z: 0 };
  let A = null, B = null, pier = null, line = [], due = 0, build = null, hold = false, wail = null, hint = 0;

  /* ---- the pier and the water she comes in by ------------------------------------------ */
  function harbor() {
    const H = A && A.harbour, P = H && H.piers && H.piers.find((p) => p.kind === "cargo"); if (!P) return null;
    const mx = (P.x0 + P.x1) / 2, bz = P.z1 + 2.05, BW = H.breakwater && H.breakwater[H.breakwater.length - 1], tip = BW ? { x: Math.min(BW.ax, BW.bx), z: BW.bz } : { x: P.x0 - 44, z: P.z1 + 18 };
    return {
      x0: P.x0, x1: P.x1, z0: P.z0, z1: P.z1, deck: P.deck, mx, bz, tip, gx: mx + GATE.z,                       // (alongside she lies bow east, her port side on the pier)
      way: [[tip.x - 95, tip.z + 185], [tip.x - 46, tip.z + 62], [tip.x - 30, tip.z + 12], [tip.x - 13, tip.z - 8], [tip.x + 8, bz + 0.9], [mx - 18, bz + 0.1], [mx, bz]],
      off: [mx - 31, bz - 0.4],                                                                         // where she stops going astern and swings
    };
  }
  /* Where she comes up: the nearest place on her way in from the open sea where nobody sees her come, so many metres beyond the
     first point of it. null: everybody looks that way, in a moment then. */
  const SEA = [-0.35, 0.937];
  function from(last) {
    const p = pier.way[0]; if (!CBZ.unseen) return 0;
    for (const d of [0, 120, 240, 380, 540]) if (CBZ.unseen({ x: p[0] + SEA[0] * d, y: 0, z: p[1] + SEA[1] * d, r: 7, h: 6 })) return d;
    return last ? 540 : null;
  }
  // a smooth line through the points, by length
  function curve(P) {
    const V = P.map((p) => new THREE.Vector3(p[0], 0, p[1])), c = new THREE.CatmullRomCurve3(V, false, "centripetal"); c.arcLengthDivisions = 160;
    return { len: c.getLength(), at: (s, out) => c.getPointAt(clamp(s / c.getLength(), 0, 1), out), dir: (s, out) => c.getTangentAt(clamp(s / c.getLength(), 0.0001, 0.9999), out) };
  }

  /* ---- the boat ---------------------------------------------------------------------------- */
  function sign() {
    const c = document.createElement("canvas"); c.width = 512; c.height = 80; const q = c.getContext("2d");
    q.fillStyle = "#f3f4f1"; q.fillRect(0, 0, 512, 80); q.fillStyle = "#d2451e"; q.fillRect(0, 0, 58, 80); q.fillStyle = "#1c3f73"; q.fillRect(66, 0, 14, 80);
    q.fillStyle = "#14233a"; q.font = "bold 54px Arial, sans-serif"; q.textBaseline = "middle"; q.fillText("COAST GUARD", 98, 43);
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
  }
  function outfit(hull) {
    const gun = hull.getObjectByName("deck_gun"); if (gun) gun.visible = false;
    const G = new THREE.Group(); G.add(hull);
    const K = C.build(), OR = 0xe05a1c, WH = 0xeef0ec;
    // a raft in its drum where the gun was, rings on the house, a lamp on the roof, a locker of jackets
    K.cyl(0.33, 1.1, 0, 1.66, 4.3, WH, 0, 0, Math.PI / 2); for (const s of [-1, 1]) { K.cyl(0.345, 0.06, s * 0.36, 1.66, 4.3, OR, 0, 0, Math.PI / 2); K.box(0.07, 0.34, 0.5, s * 0.40, 1.42, 4.3, 0x364249); }
    for (const s of [-1, 1]) for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.39; K.box(0.055, 0.115, 0.245, s * 0.895, 2.62 + Math.sin(a) * 0.26, -0.44 + Math.cos(a) * 0.26, i & 1 ? WH : OR, Math.PI / 2 - a); }
    K.cyl(0.05, 0.22, 0.45, 3.55, 1.9, 0x2a2f33); K.cyl(0.13, 0.20, 0.45, 3.74, 1.95, 0x2a2f33, Math.PI / 2); K.cyl(0.11, 0.02, 0.45, 3.74, 2.055, 0xf7f4e4, Math.PI / 2);
    for (const z of [-1.95, -5.6, 5.2]) for (const s of [-1, 1]) { K.box(0.07, 0.05, 0.30, s * (z > 5 ? 0.62 : 1.62), DECK + 0.10, z, 0x9aa2a8); K.box(0.05, 0.08, 0.06, s * (z > 5 ? 0.62 : 1.62), DECK + 0.04, z, 0x9aa2a8); }      // her cleats
    G.add(K.mesh());
    const tm = new THREE.MeshLambertMaterial({ map: sign() });
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.92, 0.30), tm); p.position.set(s * 0.866, 1.62, 0.86); p.rotation.y = s * Math.PI / 2; G.add(p); }
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.15, 10), new THREE.MeshBasicMaterial({ color: 0x2f6dff })); lamp.position.set(-0.5, 3.58, 0.2); G.add(lamp);
    G.userData.dynamic = true; G.traverse((o) => { o.userData.dynamic = true; });
    return { G, lamp };
  }
  const LOOKS = [{ torso: 0x24344f, arms: 0x24344f, collar: 0x1b273b, legs: 0x1f2836, shoes: 0x111214, skin: 0xb98258, hair: 0x1c1613, build: "m" }, { torso: 0xd9541e, arms: 0xd9541e, collar: 0x24344f, legs: 0x1f2836, shoes: 0x111214, skin: 0x8a5a3a, hair: 0x120d0b, build: "f" }];
  function hand(i) {
    const ch = CBZ.makeCharacter(LOOKS[i]); A.root.add(ch.group);
    if (CBZ.headwear) CBZ.headwear.wear(ch, "ballcap", { owner: "outfit", color: 0x1a2740, accent: 0xe05a1c });
    if (CBZ.wornKit && CBZ.wornKit.KINDS.lifevest) CBZ.wornKit.wear(ch, "lifevest");
    return { char: ch, group: ch.group, pos: ch.group.position, headY: 1.75 };
  }
  // the hull goes together a section a frame, while the storm before is still on
  function prepare() {
    if (B || !CBZ.marineHulls || !CBZ.makeCharacter) return !!B;
    if (!build) { const f = CBZ.marineHulls.build; build = f.steps ? f.steps("patrol") : { next: () => ({ done: true, value: f("patrol") }) }; return false; }
    let r; try { r = build.next(); } catch (e) { E.st = "never"; return false; }
    if (!r.done) return false;
    build = null; if (!r.value) { E.st = "never"; return false; }
    const o = outfit(r.value);
    B = { G: o.G, lamp: o.lamp, pos: new THREE.Vector3(), yaw: 0, v: 0, y: 0, pitch: 0, roll: 0, heave: 0, crew: [hand(0), hand(1)] };
    A.root.add(B.G);
    // two bollards at the end of the pier, a plank, two lines
    const K = C.build(); for (const x of [pier.x0 + 1.4, pier.x1 - 1.4]) { K.cyl(0.17, 0.5, x, pier.deck + 0.25, pier.z1 - 0.55, 0x3b3f42); K.cyl(0.23, 0.07, x, pier.deck + 0.52, pier.z1 - 0.55, 0x3b3f42); }
    B.bits = C.still(K.mesh()); A.root.add(B.bits);
    const Q = C.build(); Q.box(0.62, 0.045, 1.75, 0, 0, 0, 0xb9bcb8); for (const s of [-1, 1]) Q.box(0.035, 0.09, 1.75, s * 0.30, 0.045, 0, 0x7f8582); for (let i = 0; i < 5; i++) Q.box(0.56, 0.016, 0.03, 0, 0.030, -0.68 + i * 0.34, 0x6a706d);
    B.plank = Q.mesh(); B.plank.visible = false; A.root.add(B.plank);
    const rg = new THREE.CylinderGeometry(0.017, 0.017, 1, 5), rm = CBZ.cmat ? CBZ.cmat(0xcdbd96) : new THREE.MeshLambertMaterial({ color: 0xcdbd96 });
    B.rope = [0, 1].map(() => { const m = new THREE.Mesh(rg, rm); m.visible = false; m.frustumCulled = false; A.root.add(m); return m; });
    B.col = { minX: pier.mx - 6.9, maxX: pier.mx + 6.4, minZ: pier.bz - 1.75, maxZ: pier.bz + 1.75, y0: -4, y1: 1.5, noCam: true };
    show(false);
    return true;
  }
  function show(on) { if (!B) return; B.G.visible = on; for (const c of B.crew) c.group.visible = on; if (!on) { B.plank.visible = B.rope[0].visible = B.rope[1].visible = false; solid(false); } B.on = on; }
  function solid(on) { if (!B || !!B.in === on) return; if (on) CBZ.colliderAdd && CBZ.colliderAdd(B.col); else CBZ.colliderRemove && CBZ.colliderRemove(B.col); B.in = on; }
  const sea = (x, z) => { const y = CBZ.survSeaHeightAt ? CBZ.survSeaHeightAt(x, z) : -0.8; return Number.isFinite(y) ? y : -0.8; };
  const WK = { x: 0, z: 0, speed: 0, heading: 0, loa: 14, beam: 3.6, kind: "boat" };
  function float(dt) {                                                   // she lies on the water that is there, and leans into her turns
    const s = Math.sin(B.yaw), c = Math.cos(B.yaw), x = B.pos.x, z = B.pos.z, f = sea(x + s * 5, z + c * 5), a = sea(x - s * 5, z - c * 5), p = sea(x + c * 1.5, z - s * 1.5), r = sea(x - c * 1.5, z + s * 1.5);
    const k = 1 - Math.exp(-3.2 * dt), run = clamp((Math.abs(B.v) - 4) / 9, 0, 1), y = (f + a + p + r) / 4 + 0.03 + 0.22 * run;
    B.y = B.y0 ? B.y + (y - B.y) * Math.min(1, dt * 5) : y; B.y0 = true;
    B.pitch += (clamp(Math.atan2(a - f, 10), -0.12, 0.12) - 0.045 * run * Math.sign(B.v || 1) - B.pitch) * k;
    B.roll += (clamp(Math.atan2(p - r, 3), -0.10, 0.10) - clamp((B.turn || 0) * B.v * 0.018, -0.12, 0.12) - B.roll) * k;
    B.G.position.set(x, B.y, z); B.G.rotation.set(B.pitch, B.yaw, B.roll, "YXZ"); B.G.updateMatrixWorld(true);
    E.x = x; E.z = z;
    WK.x = x; WK.z = z; WK.speed = B.v; WK.heading = B.v < 0 ? B.yaw + Math.PI : B.yaw; if (CBZ.waterWakeFor && Math.abs(B.v) > 0.6) { try { CBZ.waterWakeFor(B, dt, WK); } catch (e) {} }
    B.lamp.visible = ((E.clock * 2.2) % 1) < 0.5;
    if (!wail) wail = C.wail("diesel"); wail.set(x, z, B.on ? 0.9 : 0); wail.revs = 0.25 + Math.min(1, Math.abs(B.v) / 9 + Math.abs(B.gas || 0));
  }
  function steer(h, rate, dt) { const d = MV().wrap(h - B.yaw), w = clamp(d * 1.8, -rate, rate); B.turn = w; B.yaw += w * dt; return Math.abs(d); }

  /* ---- somebody in her own frame ------------------------------------------------------------- */
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3(), _u = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function local(x, y, z, out) { return out.set(x, y, z).applyMatrix4(B.G.matrixWorld); }
  function put(p, x, y, z, h) { local(x, y, z, _v); p.pos.x = _v.x; p.pos.y = _v.y; p.pos.z = _v.z; if (p.group.position !== p.pos) p.group.position.copy(_v); p.group.rotation.set(0, B.yaw + h, 0); }
  function crewTick(dt) {
    const [cox, dh] = B.crew;
    put(cox, 0, DECK + 0.08, 0.95, 0); cox.char.sitting = true; cox.char.seatRef = COX;
    if (CBZ.animChar) CBZ.animChar(cox.char, 0, dt);
    // the deckhand: at the gap in the rail while she lies there, holding on by the house while she moves
    const work = E.st === "load" || E.st === "dock" || E.st === "cast"; B.dw = clamp((B.dw || 0) + (work ? dt : -dt) * 1.4, 0, 1);
    const k = smooth(B.dw);
    put(dh, 1.26, DECK, -0.36 - 0.30 * k, Math.PI / 2 - 0.55 * k * (0.4 + 0.6 * (B.gv || 0)));
    if (CBZ.animChar) CBZ.animChar(dh.char, B.dw > 0 && B.dw < 1 ? 0.8 : 0, dt);
  }
  const COX = { cushion: 0.54, floorBelow: 0, kind: "seat" }, SEAT = { cushion: 0.45, floorBelow: 0, kind: "seat" }, BOX = { cushion: 0.53, floorBelow: 0, kind: "seat" };

  /* ---- who goes ---------------------------------------------------------------------------------- */
  const isMe = (r) => r.b === CBZ.player;
  const aboard = () => E.riders.length;
  function freePlace(stand) {
    const used = E.riders.map((r) => r.k), order = stand ? [7, 6, 3, 0, 1, 2, 4, 5] : [0, 1, 3, 2, 4, 5, 6, 7];
    for (const k of order) if (used.indexOf(k) < 0) return k;
    return -1;
  }
  // out of his cot or off his bench first, if that is where he is
  function join(b) {
    const K = CBZ.survCamp;
    if (b._svc === "camp" && K) { K.rouse(b, "boat"); if (b._svc !== "boat" && !K.rising(b)) return false; }
    else { if (b._svc) C.free(b); if (!C.claim(b, "boat")) return false; }
    line.push(b); return true;
  }
  function leave(b) { if (b._svc === "boat") C.free(b); else if (b._svc === "camp" && CBZ.survCamp) CBZ.survCamp.rouse(b, null); }
  // the hurt, then yours, then whoever is closest: ten of them set out for eight places
  function call() {
    const saved = (CBZ.survAid && CBZ.survAid.saved) || [], friends = CBZ.survAid && CBZ.survAid.friends, L = [];
    for (const b of CBZ.bots) {
      if (b.dead || b._crew || b.swim || (b._inj && b._inj.state !== "up") || line.indexOf(b) >= 0) continue;
      if (b._svc && b._svc !== "camp" && b._svc !== "friend") continue;
      if (!b._svc && !C.idle(b)) continue;
      const d = C.dist(b, pier.gx, pier.z1); if (d > 165) continue;
      b._bw = d - (b.hp < 62 || b.life && b.life.lame > 0.4 ? 70 : 0) - (saved.indexOf(b) >= 0 ? 45 : 0) - (friends && friends.has(b) ? 20 : 0); L.push(b);
    }
    L.sort((a, b) => a._bw - b._bw);
    for (const b of L) {
      if (line.length >= 10) break;
      if (line.indexOf(b) >= 0 || !join(b)) continue;
      // nobody gets on a boat without the ones he came with
      const m = b.life && b.life.bond && b.life.bond.m;
      if (m) for (const o of m) if (o !== b && line.length < 12 && line.indexOf(o) < 0 && !o.dead && (C.idle(o) || o._svc === "camp" || o._svc === "friend")) join(o);
    }
  }
  function drop(b) { const i = line.indexOf(b); if (i >= 0) line.splice(i, 1); leave(b); }
  // down the pier, in a line, back from the plank
  function queue(dt) {
    const y = pier.z1 - 1.0;
    let n = 0;
    for (let i = 0; i < line.length; i++) {
      const b = line[i];
      if (!b.dead && b._svc === "camp" && CBZ.survCamp && CBZ.survCamp.rising(b)) { b._bq = 99; continue; }      // (getting up)
      if (b.dead || CBZ.bots.indexOf(b) < 0 || b._svc !== "boat" || b._inj && b._inj.state !== "up") { line.splice(i--, 1); if (b._svc === "boat") C.free(b); continue; }
      if (C.danger(b.pos.x, b.pos.z) > 0.6) { drop(b); i--; continue; }
      const far = b.pos.z < pier.z0 + 1.5 && Math.abs(b.pos.x - pier.mx) > 4, x = far ? pier.mx + (n & 1 ? 1.5 : -1.5) : pier.gx + (n & 1 ? 0.35 : -0.15), z = far ? pier.z0 - 3 : y - n * 0.85;      // (by the foot of the pier: the straight line is over the water)
      const d = C.go(b, x, z, { speed: C.dist(b, x, z) > 14 || far ? (b.hp < 50 ? 3 : 4.4) : 1.8, face: far ? null : 0 });
      b._bq = far ? d + 36 : d; n++;
    }
    line.sort((a, b) => (a._bq > 6 ? a._bq : 0) - (b._bq > 6 ? b._bq : 0));      // (whoever is there is ahead of whoever is not)
  }
  function cross(b, stand) {
    const k = freePlace(stand); if (k < 0) return false;
    if (b !== CBZ.player) { const i = line.indexOf(b); if (i >= 0) line.splice(i, 1); C.stop(b); C.hold(b); }
    E.riders.push({ b, k, t: 0, x: b.pos.x, y: b.pos.y, z: b.pos.z, st: "plank" }); return true;
  }
  const _rp = { x: 0, z: 0 };
  // the four corners of the way in: the foot of the plank, the gap in the rail, along the deck, his place
  function riderTick(r, dt) {
    const b = r.b, me = isMe(r), ch = me ? CBZ.playerChar : b.char, q = PLACE[r.k];
    r.t += dt;
    let speed = 0, h = B.yaw + q.h;
    if (r.st === "plank") {                                               // on the pier -> on the deck
      const u = clamp(r.t / 1.9, 0, 1), foot = 0.34;
      local(GATE.x + 0.1, DECK, GATE.z, _w);
      if (u < foot) { const e = smooth(u / foot); _v.set(r.x + (pier.gx - r.x) * e, r.y + (pier.deck - r.y) * e, r.z + (pier.z1 - 0.35 - r.z) * e); }
      else { const e = (u - foot) / (1 - foot); _v.set(pier.gx + (_w.x - pier.gx) * e, pier.deck + 0.06 + (_w.y - pier.deck - 0.06) * e, pier.z1 - 0.35 + (_w.z - pier.z1 + 0.35) * e); if (e > 0.1 && e < 0.8) E.giving = r; }
      speed = 1.5; h = 0;
      if (u >= 1) { r.st = "deck"; r.t = 0; r.lx = GATE.x + 0.1; r.lz = GATE.z; if (CBZ.sfxAt) CBZ.sfxAt("step", _w.x, _w.z, { volume: 0.5, pitch: 0.7 }); }
    } else if (r.st === "deck") {                                         // round the seats: to the middle, along, and across to it
      const mid = r.k === 6 ? q.x : 0, L = Math.abs(r.lx - mid) + Math.abs(q.z - r.lz) + Math.abs(q.x - mid), go = Math.min(L, r.t * 1.5);
      let x = r.lx, z = r.lz, left = go; const s1 = Math.min(left, Math.abs(mid - r.lx)); x += Math.sign(mid - r.lx) * s1; left -= s1; let lh = Math.sign(mid - r.lx) * Math.PI / 2;
      if (left > 0) { const s2 = Math.min(left, Math.abs(q.z - r.lz)); z += Math.sign(q.z - r.lz) * s2; left -= s2; if (s2 > 0) lh = q.z < r.lz ? Math.PI : 0; }
      if (left > 0) { x += Math.sign(q.x - mid) * left; lh = Math.sign(q.x - mid) * Math.PI / 2; }
      local(x, DECK, z, _v); speed = 1.4; h = B.yaw + lh;
      if (go >= L - 0.001) { r.st = "set"; r.t = 0; }
    } else if (r.st === "set") {
      local(q.x, DECK, q.z, _v); const dn = q.sit ? smooth(r.t / 0.5) : 0;
      if (q.sit) { ch.sitting = dn > 0.35; ch.seatRef = dn > 0.35 ? (q.sit > 0.5 ? BOX : SEAT) : null; }
    } else {                                                              // off again, the way he came
      ch.sitting = false; ch.seatRef = null;
      const u = clamp(r.t / 3.2, 0, 1), e = clamp((u - 0.62) / 0.38, 0, 1), m = r.k === 6 ? q.x : 0, a1 = smooth(u / 0.12), a2 = smooth((u - 0.1) / 0.32), a3 = smooth((u - 0.4) / 0.22);
      local(q.x + (m - q.x) * a1 + (GATE.x - m) * a3, DECK, q.z + (GATE.z - q.z) * a2, _v);
      if (e > 0) { local(GATE.x, DECK, GATE.z, _w); _v.lerpVectors(_w, _t.set(pier.gx, pier.deck, pier.z1 - 1.0), e); }
      speed = 1.4; h = a3 < 0.05 ? B.yaw : Math.PI;
      if (u >= 1) { E.riders.splice(E.riders.indexOf(r), 1); b.pos.x = _v.x; b.pos.y = pier.deck; b.pos.z = _v.z; if (me) own(false); else C.free(b); return; }
    }
    b.pos.x = _v.x; b.pos.y = _v.y; b.pos.z = _v.z;
    if (me) { if (b.vel && b.vel.set) b.vel.set(0, 0, 0); b.vy = 0; b.speed = 0; }
    const G = ch.group; G.position.set(_v.x, _v.y, _v.z);
    if (!me || r.st !== "set") G.rotation.y += MV().wrap(h - G.rotation.y) * Math.min(1, dt * 8);
    G.rotation.x = G.rotation.z = 0;
    if (CBZ.animChar) CBZ.animChar(ch, speed, dt);
  }

  /* ---- you ------------------------------------------------------------------------------------------- */
  function own(on) {
    const P = CBZ.player; if (on === hold) return; hold = on;
    if (on) { P._doorArc = true; P._doorArcOwner = "boat"; if (P.vel && P.vel.set) P.vel.set(0, 0, 0); P.speed = 0; }
    else { if (P._doorArcOwner === "boat") { P._doorArc = false; P._doorArcOwner = null; } if (CBZ.playerChar) { CBZ.playerChar.sitting = false; CBZ.playerChar.seatRef = null; } }
  }
  const mine = () => E.riders.find(isMe);
  function canBoard() {
    const P = CBZ.player; if (!P || P.dead || P._doorArc || P.driving || P._swim || (E.st !== "load" && !(E.st === "cast" && E.t < 1.2)) || aboard() >= PLACE.length) return false;
    if ((CBZ.verbs && CBZ.verbs.sessionOf && CBZ.verbs.sessionOf(P)) || (CBZ.survAid && CBZ.survAid.busy && CBZ.survAid.busy())) return false;
    return Math.hypot(P.pos.x - pier.gx, P.pos.z - pier.z1 + 0.6) < 2.4 && P.pos.y < pier.deck + 1;
  }
  CBZ.survBoatBoard = function () { if (!canBoard()) return false; if (CBZ.heldItem && CBZ.heldItem.clear) CBZ.heldItem.clear(); own(true); return cross(CBZ.player, true); };
  CBZ.survBoatLeave = function () { const r = mine(); if (!r || r.st !== "set" || (E.st !== "load" && E.st !== "cast")) return false; r.st = "off"; r.t = 0; return true; };
  const pt = { x: 0, y: 0, z: 0 };
  function prompts() {
    const PP = CBZ.prisonPrompt, P = CBZ.player; if (!PP || !P || P.dead) return;
    const r = mine();
    if (r) { if (r.st === "set" && E.st === "load") { local(GATE.x, DECK + 0.9, GATE.z, _v); pt.x = _v.x; pt.y = _v.y; pt.z = _v.z; PP("surv-boat", "@survBoatLeave", "Get off", { at: pt, key: "E", bind: true, d2: 1 }); } return; }
    if (canBoard()) { pt.x = pier.gx; pt.y = pier.deck + 0.95; pt.z = pier.z1 + 0.2; const d = Math.hypot(P.pos.x - pt.x, P.pos.z - pt.z); PP("surv-boat", "@survBoatBoard", "Get aboard", { at: pt, key: "E", bind: true, d2: d * d }); }
  }

  /* ---- her run ------------------------------------------------------------------------------------------ */
  function set(s) { E.st = s; E.t = 0; }
  const hail = (s, secs) => C.say(B.crew[1], s, secs || 2.6, { force: true });
  function calmLen(a, b) { CBZ.CONFIG.SURV_CALM_MIN = a; CBZ.CONFIG.SURV_CALM_MAX = b; }
  function tick(dt) {
    const D = CBZ.disasters, calm = C.calm(), live = CBZ.bots.length;
    E.t += dt; E.clock = (E.clock || 0) + dt;
    switch (E.st) {
      case "none": {
        if (!pier || live < 1) return;
        const n = surv().stats.disastersSurvived;
        if (!E.called) {
          // (the word goes round while the sky is still coming down: the quiet after this one is the long one)
          if (n >= E.next - 1 && D && D.state && D.state() !== "idle") { E.called = true; calmLen(56, 62); }
          return;
        }
        prepare();
        if (calm > 34 && B && C.wet(pier.mx, pier.z1 - 4) < 0.05) {
          const sea = from(calm < 50); if (sea == null) return;
          E.called = false; calmLen(28, 38); E.riders.length = 0; line.length = 0;
          E.path = curve(sea ? [[pier.way[0][0] + SEA[0] * sea, pier.way[0][1] + SEA[1] * sea]].concat(pier.way) : pier.way); E.s = 0; B.v = sea ? 22 : 13; E.path.at(0, _v); E.path.dir(1, _w); B.pos.copy(_v); B.yaw = Math.atan2(_w.x, _w.z); B.y0 = false; B.dw = 0; show(true); set("in"); call();
          if (CBZ.sfxAt) CBZ.sfxAt("horn", B.pos.x, B.pos.z, { volume: 1.4, pitch: 0.55 });
        }                                                                                              // (the sea is over the pier: not this time, and the word stands)
        return;
      }
      case "in": {
        const left = E.path.len - E.s, inner = left < 95;
        const cap = Math.min(inner ? 6.5 : left > 340 ? 23 : 14, Math.sqrt(2 * 0.95 * Math.max(0, left)) + 0.22);
        B.v += clamp(cap - B.v, -2.6 * dt, 2 * dt); E.s = Math.min(E.path.len, E.s + B.v * dt);
        E.path.at(E.s, _v); B.pos.x = _v.x; B.pos.z = _v.z; E.path.dir(Math.min(E.path.len, E.s + 2.5), _w);
        steer(left < 14 ? Math.PI / 2 : Math.atan2(_w.x, _w.z), 0.8, dt);
        if (inner && !E.hailed) { E.hailed = true; hail("Coast Guard! Wounded first! Eight of you!"); if (CBZ.sfxAt) CBZ.sfxAt("horn", B.pos.x, B.pos.z, { volume: 1.2, pitch: 0.55 }); }
        queue(dt);
        if (left < 0.25) { B.v = 0; B.turn = 0; B.pos.x = pier.mx; B.pos.z = pier.bz; set("dock"); solid(true); E.hailed = false; }
        return;
      }
      case "dock":                                                              // two lines, then the plank
        steer(Math.PI / 2, 0.3, dt); queue(dt);
        if (E.t > 1.9) { set("load"); E.gap = 0.4; hail("One at a time. Give me your hand."); }
        return;
      case "load": {
        queue(dt); E.gap -= dt;
        const n = aboard(), b = line[0], next = b && b._bq < 0.75;
        if (n >= PLACE.length) { if (E.riders.every((r) => r.st === "set") || E.t > 90) { hail(line.length || (CBZ.player && !mine() && !CBZ.player.dead) ? "That's all she'll carry! We'll come back!" : "Everybody hold on!"); set("cast"); } return; }
        // (one of them at a time; and the last two places wait a moment for whoever is standing there)
        if (next && E.gap <= 0 && !E.riders.some((r) => r.st === "plank" || r.st === "off")) { cross(b, false); E.gap = n >= PLACE.length - 2 && canBoard() ? 3.2 : 0.55; }
        if ((E.more = (E.more || 0) - dt) <= 0) { E.more = 4; if (line.length + n < 9) call(); }
        if (calm < 9 && !E.last && calm > 0) { E.last = true; hail("Last call! We're not staying for the next one!"); if (CBZ.sfxAt) CBZ.sfxAt("horn", B.pos.x, B.pos.z, { volume: 1.2, pitch: 0.55 }); }
        // the sky has started again: that is that
        if ((D && D.state && D.state() !== "idle") || E.t > 100 || C.danger(pier.mx, pier.z1 - 3) > 0.5) { if (!E.riders.some((r) => r.st === "plank" || r.st === "off")) { hail("That's it, cast off! Go, go!"); set("cast"); } }
        return;
      }
      case "cast":
        E.last = false;
        if (E.riders.some((r) => r.st === "off")) return;
        if (E.t < 1.9) return;
        for (const b of line) { leave(b); if (b._bq < 9) b.pause = 3; } line.length = 0;             // (they stand and watch her go)
        solid(false); set("astern"); B.v = 0; B.gas = 0.6; if (CBZ.sfxAt) CBZ.sfxAt("horn", B.pos.x, B.pos.z, { volume: 1, pitch: 0.55 });
        return;
      case "astern": {                                                           // backward off the pier, her bow coming round to the sea
        const left = B.pos.x - pier.off[0], sp = Math.min(4.4, Math.sqrt(2 * 1.3 * Math.max(0, left)) + 0.3); B.v += clamp(-sp - B.v, -1.7 * dt, 1.7 * dt);
        B.pos.x += B.v * dt; B.pos.z += (pier.off[1] - B.pos.z) * Math.min(1, dt * 0.6);
        if (left < 12) steer(Math.PI / 4, 0.28, dt); else B.turn = 0;
        if (left < 0.6) { E.path = curve([[B.pos.x, B.pos.z], [pier.tip.x + 6, pier.bz + 1.2], [pier.tip.x - 14, pier.tip.z - 7], [pier.tip.x - 32, pier.tip.z + 16], [pier.tip.x - 52, pier.tip.z + 70], [pier.tip.x - 110, pier.tip.z + 230], [pier.tip.x - 110 + SEA[0] * 900, pier.tip.z + 230 + SEA[1] * 900]]); E.s = 0; B.v = 0; set("swing"); }
        return;
      }
      case "swing": {                                                            // both screws, one against the other
        E.path.dir(2, _w); const h = Math.atan2(_w.x, _w.z), d = h - B.yaw;          // (down through south, never across the pier)
        const w = Math.min(0.55, 0.12 + E.t * 0.25), k = MV().wrap(d); B.gas = 0.8;
        if (Math.abs(k) > 0.25) { B.turn = -w; B.yaw -= w * dt; } else { B.gas = 0; set("out"); }
        return;
      }
      case "out": {
        const a = E.path.len - E.s, harbor = E.s < 62;
        B.v += clamp((harbor ? 7 : E.s > 330 ? 23 : 17) - B.v, -2 * dt, 1.9 * dt); E.s = Math.min(E.path.len, E.s + B.v * dt); E.path.at(E.s, _v); B.pos.x = _v.x; B.pos.z = _v.z; E.path.dir(Math.min(E.path.len, E.s + 4), _w); steer(Math.atan2(_w.x, _w.z), 0.8, dt);
        if (!E.away && B.pos.z > pier.tip.z + 26) { E.away = true; clear(); }
        if (a < 4 || a < 905 && (!CBZ.unseen || CBZ.unseen(B.G))) { gone(); set("none"); }          // (out at sea, once nobody sees her any more)
        return;
      }
    }
  }
  /* PAST THE LIGHT. Whoever is on her is off the island: they are not in the
     count any more, and nothing that happens there happens to them. */
  function clear() {
    const saved = (CBZ.survAid && CBZ.survAid.saved) || [], me = mine(); let n = 0, yours = 0;
    for (const r of E.riders) if (!isMe(r)) { n++; if (saved.indexOf(r.b) >= 0) yours++; r.b._gone = true; if (CBZ.survLife) CBZ.survLife.untie(r.b); const i = CBZ.bots.indexOf(r.b); if (i >= 0) CBZ.bots.splice(i, 1); }
    E.trips++; E.safe += n; E.safeYours += yours; E.next = surv().stats.disastersSurvived + EVERY;
    if (me && !CBZ.player.dead && g.state === "playing") {
      const st = surv().stats; E.rescued = true; E.withYou = n; E.yoursWith = yours; st.placement = 1; st.left = CBZ.bots.length;
      if (CBZ.winGame) CBZ.winGame("survival");
    }
  }
  function letGo() { for (const r of E.riders) if (!isMe(r)) { const b = r.b; if (b._gone) { b._gone = false; CBZ.bots.push(b); CBZ.dropSurvivorBot(b); } else C.free(b); } E.riders.length = 0; }
  function gone() { letGo(); show(false); E.away = false; if (wail) { wail.stop(); wail = null; } }

  /* ---- hands, lines and the plank, after every other pose ------------------------------------------------ */
  function rope(m, ax, ay, az, bx, by, bz, k) {
    _v.set(ax, ay, az); _w.set(bx, by, bz); _w.lerpVectors(_v, _w, k); _t.subVectors(_w, _v); const L = _t.length(); if (L < 0.02) { m.visible = false; return; }
    m.visible = true; m.position.addVectors(_v, _w).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(UP, _t.multiplyScalar(1 / L)); m.scale.set(1, L, 1);
  }
  C.late(function (dt) {
    if (!B || !B.on || E.st === "none" || E.st === "never") return;
    const [cox, dh] = B.crew;
    // the wheel, and a little of it
    const a = clamp((B.turn || 0) * 1.1, -0.8, 0.8);
    for (const s of [-1, 1]) { local(s * 0.17 * Math.cos(a), DECK + 0.95 - s * 0.17 * Math.sin(a), 1.30, _v); C.reach(cox.char, _v, s > 0 ? "l" : "r", 1); if (cox.char.setHandPose) cox.char.setHandPose(s > 0 ? "l" : "r", "grip"); }
    // one hand on the house, the other to whoever is on the plank
    local(0.93, DECK + 1.12, -0.10, _v); C.reach(dh.char, _v, "l", 1); if (dh.char.setHandPose) dh.char.setHandPose("l", "grip");
    const r = E.giving; E.giving = null; B.gv = clamp((B.gv || 0) + (r ? dt : -dt) * 3, 0, 1);
    if (r && r.st === "plank") {
      const ch = isMe(r) ? CBZ.playerChar : r.b.char, p = r.b.pos, k = smooth(B.gv); dh.char.body.rotation.x += 0.22 * k; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(dh.char); dh.char.group.updateMatrixWorld(true);
      _w.set((dh.pos.x + p.x) / 2, Math.max(p.y, dh.pos.y) + 1.02, (dh.pos.z + p.z) / 2);
      C.reach(dh.char, _w, "r", k); if (ch && !(isMe(r) && CBZ.fps && CBZ.fps.active)) C.reach(ch, _w, "l", k);
      if (dh.char.setHandPose) dh.char.setHandPose("r", "grip"); if (ch && ch.setHandPose) ch.setHandPose("l", "grip");
    } else if (E.st === "in" && E.path && E.path.len - E.s < 60) { local(1.9, DECK + 1.95, -0.5 + 0.22 * Math.sin(E.clock * 6), _v); C.reach(dh.char, _v, "r", 1); }      // his arm up to them, coming in
    else if (E.st === "dock" && E.t < 1.1) { local(1.75, DECK + 1.2 + 0.5 * Math.sin(E.t * 5), -0.9, _v); C.reach(dh.char, _v, "r", Math.min(1, E.t * 4)); }
    // people hang on to things
    for (const q of E.riders) if (q.st === "set") {
      const me = isMe(q), ch = me ? CBZ.playerChar : q.b.char; if (!ch || (me && CBZ.fps && CBZ.fps.active)) continue;
      if (q.k === 6) { local(-1.51, DECK + 0.92, -1.84, _v); C.reach(ch, _v, "l", 1); local(-0.90, DECK + 1.2, -1.02, _v); C.reach(ch, _v, "r", 0.0); }
      else if (q.k === 7) { local(-0.52, DECK + 0.98, -3.98, _v); if (_v.distanceTo(ch.group.position) < 2) C.reach(ch, _v, "l", 0.0); }
      else if (B.v > 5) { const s = Math.sign(PLACE[q.k].x); local(PLACE[q.k].x + (q.k < 4 ? s * 0.12 : 0), DECK + 0.46, PLACE[q.k].z + (q.k < 4 ? 0.30 : 0.05), _v); C.reach(ch, _v, s < 0 ? "l" : "r", 0.9); }
      if (ch.body && Math.abs(B.v) > 4 && !me) { ch.body.rotation.x += 0.07; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch); }
    }
    // lines: thrown, over the bollard, tight; and in again
    const k = E.st === "dock" ? smooth(E.t / 0.9) : E.st === "load" ? 1 : E.st === "cast" ? 1 - smooth((E.t - 0.9) / 0.8) : 0;
    if (k > 0.01) {
      local(0.62, DECK + 0.13, 5.2, _u); let x = _u.x, y = _u.y, z = _u.z; rope(B.rope[0], x, y, z, pier.x1 - 1.4, pier.deck + 0.40, pier.z1 - 0.55, k);
      local(1.62, DECK + 0.13, -5.6, _u); x = _u.x; y = _u.y; z = _u.z; rope(B.rope[1], x, y, z, pier.x0 + 1.4, pier.deck + 0.40, pier.z1 - 0.55, k);
      if (!E.tied && k > 0.95) { E.tied = true; if (CBZ.sfxAt) CBZ.sfxAt("cloth", pier.x1, pier.z1, { volume: 0.7, pitch: 0.7 }); }
    } else { B.rope[0].visible = B.rope[1].visible = false; E.tied = false; }
    const pk = E.st === "dock" ? smooth((E.t - 0.9) / 0.9) : E.st === "load" ? 1 : E.st === "cast" ? 1 - smooth(E.t / 0.8) : 0;
    B.plank.visible = pk > 0.01;
    if (pk > 0.01) {
      local(GATE.x + 0.15, DECK + 0.05, GATE.z, _w); const az = pier.z1 - 0.42, ay = pier.deck + 0.05, run = _w.z - az, dr = ay - _w.y;
      B.plank.position.set(pier.gx, (ay + _w.y) / 2 + (1 - pk) * 0.25, (az + _w.z) / 2 + (1 - pk) * 1.35); B.plank.rotation.set(Math.atan2(dr, run), 0, 0);
      if (pk >= 1 && !E.down) { E.down = true; if (CBZ.sfxAt) CBZ.sfxAt("metal_hit", pier.gx, pier.z1, { volume: 0.5, pitch: 0.6 }); }
    } else E.down = false;
  });

  /* ---- the word going round --------------------------------------------------------------------------------- */
  const NEWS_IN = ["The Coast Guard boat is at the cargo pier now.", "Eight places. The wounded go first.", "She will not wait for the next one."], NEWS_ON = ["The Coast Guard is sending a boat.", "The cargo pier, as soon as this one passes.", "Eight places. The wounded go first."];
  E.news = function () {                                                        // surv_warn.js reads it on the air; the camp talks about it
    if (E.st === "in" || E.st === "dock" || E.st === "load") return NEWS_IN;
    if (E.called) return NEWS_ON;
    return null;
  };
  const TALK = ["There's a boat coming. The cargo pier.", "They're taking the hurt ones first.", "Eight places. That's what I heard.", "If there's a place on it, you take it."];
  if (CBZ.survCamp && CBZ.survCamp.lines) CBZ.survCamp.lines((n) => E.called || E.st === "in" || E.st === "load" ? (n % 2 ? TALK[(n >> 1) % TALK.length] : null) : E.trips && n % 4 === 1 ? "They'll come back. They said they would." : null);

  /* ---- the card at the end (systems/state.js) ------------------------------------------------------------------ */
  E.fill = function (box) {
    if (!E.rescued) return false;
    const AID = CBZ.survAid, one = (id, v, l) => { const e = document.getElementById(id); if (!e) return; e.textContent = v; const n = e.nextElementSibling; if (n) n.textContent = l; };
    const logo = box && box.querySelector(".logo"); if (logo) logo.textContent = "RESCUED";
    one("swPlace", String(E.withYou + 1), "On the boat"); 
    const helped = AID && AID.helped ? AID.helped() : 0;
    if (helped > 0) { const saved = AID.saved, on = saved.filter((b) => !b.dead && CBZ.bots.indexOf(b) >= 0).length; one("swDis", String(helped), "You helped"); roll(box, [[E.safeYours, "of them got off the island"], [on, "of them still there, alive"], [Math.max(0, saved.length - on - E.safeYours), "of them did not make it"]]); }
    else { one("swDis", String(surv().stats.disastersSurvived), "Disasters"); roll(box, []); }
    return true;
  };
  function roll(box, rows) {                                                        // what became of them, a line each, only what there is
    let e = box && box.querySelector("#swFate"); if (!e && box) { e = document.createElement("div"); e.id = "swFate"; e.style.cssText = "margin:-4px 0 16px;font-size:15px;line-height:1.55;opacity:.86"; const s = box.querySelector(".stats"); if (s) s.after(e); }
    if (!e) return; e.textContent = ""; for (const [n, t] of rows) if (n > 0) { const d = document.createElement("div"); d.textContent = n + " " + t; e.appendChild(d); }
    e.style.display = e.childNodes.length ? "" : "none";
  }
  E.wipe = (box) => roll(box, []);

  C.onMatch(function (arena) {
    if (A && B) { letGo(); show(false); }
    if (A !== arena) { B = null; build = null; }
    A = arena; pier = harbor(); line.length = 0; own(false); if (wail) { wail.stop(); wail = null; }
    E.riders.length = 0; E.next = EVERY; E.called = E.rescued = E.away = E.last = E.hailed = false; E.trips = E.safe = E.safeYours = E.withYou = E.yoursWith = 0; E.giving = null; E.clock = 0; calmLen(28, 38); set("none");
  });
  CBZ.onUpdate(24.7, function (dt) {
    if (!C.on() || E.st === "never") return;
    tick(dt);
    if (E.st === "none" || !B || !B.on) return;
    float(dt); crewTick(dt);
    for (let i = E.riders.length - 1; i >= 0; i--) {
      const r = E.riders[i]; if (r.b.dead) { E.riders.splice(i, 1); if (isMe(r)) own(false); continue; }
      riderTick(r, dt);
    }
    prompts();
  });
  CBZ.onAlways && CBZ.onAlways(52.4, function () { if (hold && !(C.on() && (g.state === "playing" || g.state === "won"))) own(false); });
})();
