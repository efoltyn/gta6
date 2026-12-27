/* ============================================================
   games/bomb-survivor-folk.js — THE PEOPLE UNDER IT.

   Everybody on foot on the second night, each with a home, a temper and a
   reason to be where he is:

     neighbors   who was left alive by the first night (BombCity's roster).
                 They go about their evening until the siren; then the quick
                 run, the steady walk, one goes back to his own door for
                 something, one freezes against a wall until somebody takes his
                 arm, one stops for whoever is down. They hear a bomb coming and
                 go flat. A blast throws the near and hurts the not so near, and
                 the hurt sit where they fell and call.
     the crews   three to a gun: a layer on the seat with the wheel in his
                 hands, a loader who carries clips from the chest to the guide,
                 a range man with the tube at his eye, turned to what he sees.
     the engine  three firemen and a pump that comes through the streets that
                 are open: hose run out, branch braced, water where it is aimed,
                 as long as there is water in the main.
     the warden  winds the siren by hand, waves them in, pulls the curtain to.

     BombFolk(G) -> F { spawn(), step(dt), blast(...), nearest..., shelters, ... }
   ============================================================ */
(function () {
  "use strict";
  window.BombFolk = function (G) {
    const THREE = G.THREE, CBZ = G.CBZ, clamp = G.clamp, wrap = G.wrapPi, fx = G.fx, C = G.city, K = G.plane, S = G.snd, micro = CBZ.micro, cam = CBZ.camera, MV = CBZ.moves, PHONE = !!CBZ.studio.touchDevice;
    const h01 = CBZ.hash01, rnd = Math.random, F = { all: [], civs: [], crews: [], fire: null, shelters: [], trapped: [], alarm: false, clear: false, t: 0, saved: 0, dug: 0 };
    const matV = new THREE.MeshLambertMaterial({ vertexColors: true }), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();
    const D2 = function (a, x, z) { return Math.hypot(a.x - x, a.z - z); }, eye = function (p) { return Math.hypot(cam.position.x - p.x, cam.position.y - (p.y || 0), cam.position.z - p.z); };
    function mesh(geo, parent, x, y, z) { const m = new THREE.Mesh(geo, matV); m.position.set(x || 0, y || 0, z || 0); m.castShadow = true; m.receiveShadow = true; (parent || CBZ.scene).add(m); return m; }

    // ============================================================ A PERSON
    function person(role, o, x, z, more) {
      const g = CBZ.studio.cast(role, o); if (!g) return null; g.position.set(x, G.groundAt(x, z), z); CBZ.scene.add(g);
      const a = Object.assign({ role: role, kind: "civilian", group: g, pos: g.position, char: g.userData.charRig, hp: 100, maxHp: 100, dead: false, ko: 0, state: "idle", yaw: rnd() * 6.28, sp: 0, t: 0, lod: 0, acc: 0, path: null, up: true, hidden: false, flat: 0, say: 0 }, more || {});
      a.m = MV.motor(a); a.ph = h01(role + F.all.length + "ph"); F.all.push(a); return a;
    }
    F.person = person;
    const hand = function (a, arm, x, y, z, k) { _v.set(x, y, z); try { return CBZ.charArmTo(a.char, _v, arm, k == null ? 1 : k); } catch (e) { return null; } };
    F.hand = hand;
    // a point in his own frame: forward f, right r, up y
    const local = function (a, r, y, f, out) { const s = Math.sin(a.yaw), c = Math.cos(a.yaw), p = a.pos; return out.set(p.x + s * f - c * r, p.y + y, p.z + c * f + s * r); };
    F.local = local;
    function speak(a, text, o) { if (a.dead || a.hidden || (a.say > 0 && !(o && o.force))) return false; a.say = 2.6 + rnd() * 2; const ok = CBZ.speech.say(a, text, Object.assign({ secs: 1.3 + text.length * 0.05, force: true, important: true }, o || {})); if (ok) S.voice(Math.max(2, (text.length / 4) | 0), a.f ? 205 : 122, true); return ok; }
    F.speak = speak;

    // walk him to (x,z) through the streets: round corners, round holes
    function go(a, x, z, speed) { a.path = G.routeTo(a.pos, { x: x, z: z }); a.want = speed; a.gx = x; a.gz = z; }
    const MO = { speed: 1.4, stop: 0.35, leg: false, nbrs: null, nbrN: 0, lod: 1 };
    function walk(a, dt) {
      if (!a.path || !a.path.length) { a.sp = 0; MO.speed = 0; return true; }
      const w = a.path[0], last = a.path.length === 1; let tx = w.x, tz = w.z; const d = Math.hypot(tx - a.pos.x, tz - a.pos.z);
      if (d < (last ? 0.45 : 1.8)) { a.path.shift(); return a.path.length === 0; }
      // a hole in the way: bear off round the side that is shorter
      const ux = (tx - a.pos.x) / d, uz = (tz - a.pos.z) / d, c = d > 2 ? C.blocked(a.pos.x + ux * 2.6, a.pos.z + uz * 2.6) : null;
      if (c) { const s = (c.x - a.pos.x) * uz - (c.z - a.pos.z) * ux > 0 ? 1 : -1; tx = a.pos.x + ux * 1.2 - uz * s * 3; tz = a.pos.z + uz * 1.2 + ux * s * 3; }
      MO.speed = a.want; MO.leg = !last; MO.stop = 0.35; MO.accel = a.want > 3 ? 6 : 3.4;
      const ox = a.pos.x, oz = a.pos.z; MV.step(a.m, a.pos, a.yaw, tx, tz, MO, dt); a.yaw = a.m.yaw; micro.resolveCircle(a.pos, 0.34, a.pos.y, 1.75); a.pos.y = G.groundAt(a.pos.x, a.pos.z);
      a.sp = a.m.gs; const mv = Math.hypot(a.pos.x - ox, a.pos.z - oz);
      if (mv < a.want * dt * 0.2) { a.stuck = (a.stuck || 0) + dt; if (a.stuck > 1.6) { a.stuck = 0; if (a.path.length > 1) a.path.shift(); else { a.path = null; return true; } } } else a.stuck = 0;
      return false;
    }
    F.go = go;
    // keep to a spot that moves (at somebody's heel, behind the man on the hose)
    function heel(a, x, z, speed) { const w = a.heel || (a.heel = { p: { x: 0, z: 0 }, path: [] }); w.p.x = x; w.p.z = z; if (!w.path.length) w.path.push(w.p); a.path = w.path; a.want = speed; }
    function parts(g) { const L = []; g.traverse(function (o) { if (o.isMesh && o.castShadow) L.push(o); }); return L; }
    // move the skeleton: every frame up close, every few far off, never out of sight
    function pose(a, dt) {
      const g = a.group; g.rotation.y = a.yaw; if (a.hidden) return false; const d = eye(a.pos); a.acc += dt; const n = d < 22 ? 1 : d < 55 ? 2 : d < 120 ? 4 : 9; a.lod = (a.lod + 1) % n; if (a.lod) return false;
      const sh = d < 38; if (sh !== a.shade) { a.shade = sh; (a.ms || (a.ms = parts(g))).forEach(function (m) { m.castShadow = sh; }); }      // (a man across the square has no shadow worth drawing him twice for)
      const nr = d < (a.face ? 17 : 13); if (nr !== a.face) { a.face = nr; if (CBZ.human && CBZ.human.faceLod) CBZ.human.faceLod(a.char, nr); }      // (and no eyelashes)
      try { CBZ.animChar(a.char, a.sp, a.acc); } catch (e) {} a.adt = a.acc; a.acc = 0; if (d < 60) g.updateMatrixWorld(true); return d < 45;
    }
    F.pose = pose;

    // ============================================================ THE SHELTERS
    /* A hood over a stair on the square and in each quarter of the town, wherever
       those houses still stand. Under each is the same kind of cellar; the one
       you are in is the one that is drawn. */
    const CEL = { y: -90, x: (G.townRect.minX + G.townRect.maxX) / 2, z: (G.townRect.minZ + G.townRect.maxZ) / 2, w: 5.4, l: 15 };
    F.CEL = CEL; const STAIR = F.STAIR = { x: CEL.x - 0.9, y: CEL.y, z: CEL.z + 6.1 };
    const hood = (function () { const L = []; for (const s of [-1, 1]) L.push(K.box(0.22, 1.9, 3.0, s * 1.05, 0.95, 0, 0x77726a)); const roof = K.box(2.5, 0.2, 3.4, 0, 2.02, -0.05, 0x858076, 0.1); L.push(roof, K.box(2.1, 1.9, 0.2, 0, 0.95, -1.45, 0x77726a), K.box(1.9, 0.02, 2.7, 0, 0.02, 0, 0x050505)); for (let k = 0; k < 5; k++) L.push(K.box(1.86, 0.02, 0.3, 0, 0.03 + (4 - k) * 0.012, 1.2 - k * 0.5, k < 1 ? 0x3a3733 : k < 2 ? 0x24211f : 0x0e0d0c)); L.push(K.box(1.9, 1.7, 0.04, 0, 1.0, -0.9, 0x040404));
      const bag = function (x, y, z, r) { const b = new THREE.SphereGeometry(0.5, 8, 6); b.scale(0.62, 0.17, 0.36); b.rotateY(r); b.translate(x, y, z); return K.paint(b, h01("bg" + x + y + z) < 0.5 ? 0x8b7a58 : 0x7b6b4c); }; for (const s of [-1, 1]) for (let r = 0; r < 5; r++) for (let k = 0; k < 5; k++) L.push(bag(s * (1.45 + (4 - r) * 0.03), 0.13 + r * 0.25, -1.3 + k * 0.62 + (r % 2) * 0.28, Math.PI / 2)); return K.merge(L); })();
    const heap = (function () { const L = []; for (let i = 0; i < 26; i++) { const a = h01("hp" + i) * 6.28, r = Math.sqrt(h01("hr" + i)) * 1.25, s = 0.2 + 0.32 * h01("hs" + i); L.push(K.box(s * 1.5, s * 0.8, s, Math.cos(a) * r, 0.16 + (1.25 - r) * 0.42 * h01("hy" + i), Math.sin(a) * r, [0x6e4b3c, 0x77706a, 0x8d857a, 0x4e3a30][i % 4], a, r * 3, a * 2)); } L.push(K.box(2.0, 0.12, 0.16, 0.3, 0.62, 0.2, 0x5a4630, 0.2, 0.7, 0.28)); return K.merge(L); })();
    const signT = (function () { const c = document.createElement("canvas"); c.width = 256; c.height = 64; const x = c.getContext("2d"); if (!x) return null; x.fillStyle = "#0f1418"; x.fillRect(0, 0, 256, 64); x.fillStyle = "#e8e4d6"; x.font = "bold 40px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("SHELTER", 128, 34); return new THREE.CanvasTexture(c); })();
    function shelters() {
      const R = G.townRect, cx = CEL.x, cz = CEL.z, q = 78;
      for (const o of [[0, 0], [-q, -q], [q, -q], [-q, q], [q, q]]) {
        let best = null, bd = 1e9; for (const L of G.LOTS) { if (C.isDown(L) || !L.door || F.shelters.some(function (s) { return s.L === L; })) continue; const d = Math.hypot(L.door.x - cx - o[0], L.door.z - cz - o[1]); if (d < bd) { bd = d; best = L; } }
        if (!best || bd > 70) continue; const n = best.door, tx = -n.nz, tz = n.nx; let sd = 1; const px = function (s) { return n.x + n.nx * 0.2 + tx * s * 4.2; }, pz = function (s) { return n.z + n.nz * 0.2 + tz * s * 4.2; }; if (C.blocked(px(1), pz(1))) sd = -1;
        const x = px(sd), z = pz(sd), g = new THREE.Group(), yaw = Math.atan2(n.nx, n.nz); g.position.set(x, G.groundAt(x, z), z); g.rotation.y = yaw; CBZ.scene.add(g); mesh(hood, g);
        if (signT) { const s = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.42), new THREE.MeshBasicMaterial({ map: signT, color: 0x9a968a })); s.position.set(0, 2.36, 1.62); g.add(s); }
        const H = { i: F.shelters.length, L: best, x: x, z: z, yaw: yaw, g: g, mouth: { x: x + n.nx * 2.3, z: z + n.nz * 2.3 }, down: { x: x - n.nx * 0.2, z: z - n.nz * 0.2 }, inside: [], dig: 1, heavy: 22, shut: false, heap: null }; H.pos = H.mouth; F.shelters.push(H);
        const c = Math.cos(yaw), s0 = Math.sin(yaw); for (const s of [-1, 1]) H["c" + s] = micro.addBoxCollider(x + c * s * 1.5, 1, z - s0 * s * 1.5, 0.9, 2, 3.0, { yaw: yaw }); H.cb = micro.addBoxCollider(x - Math.sin(yaw) * 1.6, 1, z - Math.cos(yaw) * 1.6, 3.4, 2, 0.3, { yaw: yaw });
      }
    }
    // the nearest one with a way in
    F.shelterNear = function (x, z) { let b = null, bd = 1e9; for (const s of F.shelters) { if (s.dig < 1) continue; const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; b = s; } } return b; };

    // ---- the cellar itself
    let cel = null;
    function cellar() {
      if (cel) return cel; const g = new THREE.Group(); g.position.set(CEL.x, CEL.y, CEL.z); g.visible = false; CBZ.scene.add(g); const L = [], w = CEL.w, l = CEL.l, N = 10;
      const lit = function (geo) { const p = geo.attributes.position, c = geo.attributes.color; for (let i = 0; i < p.count; i++) { let k = 0.3; for (const lz of [-3.6, 3.2]) { const d = Math.hypot(p.getX(i), p.getY(i) - 1.95, p.getZ(i) - lz); k += 2.6 / (1 + d * d * 0.5); } k = Math.min(2.5, k); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k * 0.94, c.getZ(i) * k * 0.82); } return geo; };
      const ringOf = function (z) { const r = [[-w / 2, 0, z], [-w / 2, 1.15, z]]; for (let k = 1; k < N; k++) { const a = Math.PI * (1 - k / N); r.push([Math.cos(a) * w / 2, 1.15 + Math.sin(a) * 1.42, z]); } r.push([w / 2, 1.15, z], [w / 2, 0, z]); return r; };
      const rings = []; for (let k = 0; k <= 30; k++) rings.push(ringOf(-l / 2 + l * k / 30)); const v = K.loft(rings, false); const P = K.paint(v, 0x7a4f3e); const pc = P.attributes.color, pp = P.attributes.position; for (let i = 0; i < pp.count; i += 3) { const k = 0.78 + 0.34 * h01("br" + Math.floor(pp.getZ(i) * 2.6) + "," + Math.floor(pp.getY(i) * 4) + (pp.getX(i) > 0)); for (let j = 0; j < 3; j++) pc.setXYZ(i + j, pc.getX(i + j) * k, pc.getY(i + j) * k, pc.getZ(i + j) * k); }
      L.push(P); const fl = new THREE.PlaneGeometry(w, l, 10, 26); fl.rotateX(-Math.PI / 2); L.push(K.paint(fl, 0x5c574f)); for (const z of [-l / 2, l / 2]) { const e = new THREE.PlaneGeometry(w, 2.7, 10, 6); if (z > 0) e.rotateY(Math.PI); e.translate(0, 1.35, z); L.push(K.paint(e, 0x6e4738)); }
      for (const s of [-1, 1]) { L.push(K.box(0.42, 0.05, l - 2.4, s * (w / 2 - 0.36), 0.44, -0.4, 0x6a4d30)); for (let k = 0; k < 6; k++) L.push(K.box(0.36, 0.42, 0.07, s * (w / 2 - 0.36), 0.21, -6 + k * 2.3, 0x553d26)); for (let k = 0; k < 4; k++) L.push(K.box(0.16, 1.2, 0.5, s * (w / 2 - 0.06), 0.6, -5.4 + k * 3.6, 0x5f3e31)); }
      // the cot, the buckets, the shovel, the shelf of tins, the crossed props somebody has put under the crown
      L.push(K.box(0.8, 0.06, 2.0, 1.35, 0.42, 6.0, 0x5a5f4c), K.box(0.78, 0.12, 0.42, 1.35, 0.5, 6.72, 0xb9b09a)); for (const x of [0.98, 1.72]) for (const z of [5.1, 6.9]) L.push(K.box(0.05, 0.42, 0.05, x, 0.21, z, 0x3c2c1c)); L.push(K.cyl(0.17, 0.13, 0.3, -1.5, 0.15, 6.6, 0x7e1d18), K.cyl(0.17, 0.13, 0.3, -1.1, 0.15, 6.8, 0x7e1d18), K.box(1.3, 0.04, 0.22, 0, 1.5, -7.36, 0x553d26)); for (let k = 0; k < 6; k++) L.push(K.cyl(0.05, 0.05, 0.13, -0.5 + k * 0.2, 1.59, -7.36, [0x8a8f88, 0x9a4a2a, 0x6b7a4a][k % 3]));
      for (const z of [-1.4, 1.6]) for (const s of [-1, 1]) L.push(K.box(0.14, 2.0, 0.14, s * 1.55, 1.0, z, 0x6a4d30), K.box(0.14, 0.14, 3.2, 0, 2.05, z, 0x6a4d30, 0, Math.PI / 2)); for (let k = 0; k < 7; k++) L.push(K.box(1.7, 0.22, 0.32, -0.9, 0.11 + k * 0.24, 6.9 - 0 + k * 0.1, 0x4c4842));
      const m = new THREE.Mesh(K.merge(L.map(lit)), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); g.add(m);
      const lamps = [-3.6, 3.2].map(function (z) { const p = new THREE.Group(); p.position.set(0, 2.55, z); g.add(p); p.add(new THREE.Mesh(K.merge([K.cyl(0.008, 0.008, 0.5, 0, -0.25, 0, 0x101010), K.cyl(0.05, 0.12, 0.08, 0, -0.5, 0, 0x33362c), K.cyl(0.1, 0.1, 0.03, 0, -0.74, 0, 0x33362c)]), matV)); const b = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd28a, fog: false, toneMapped: false })); b.position.y = -0.63; p.add(b); return { p: p, b: b, a: 0, v: 0, ph: z }; });
      const fall = mesh(heap, g, STAIR.x - CEL.x, 0, STAIR.z - CEL.z); fall.visible = false;
      cel = { g: g, lamps: lamps, m: m.material, jolt: 0, dark: 0, fall: fall }; return cel;
    }
    F.enter = function (H) {      // the cellar under H, with whoever got into it
      cellar(); cel.g.visible = true; F.under = H; H.inside.forEach(function (a, i) { seatDown(a, i); });
    };
    F.leave = function () { if (!cel) return; cel.g.visible = false; const H = F.under; F.under = null; if (H) for (const a of H.inside) { a.group.visible = false; a.hidden = true; } };
    const benchZ = function (i) { const n = i % 22; return 2.6 - (n >> 1) * 0.9 - (n % 2) * 0.4; };
    function seatDown(a, i) {
      const s = i % 2 ? 1 : -1, z = benchZ(i); a.hidden = false; a.group.visible = true; const ch = a.char; ch.pose = null; ch.crouch = false; ch.pronePose = false; ch.kneelB = 0; a.upd = false;
      if (a.lying) { a.pos.set(CEL.x + 1.35, CEL.y + 0.49, CEL.z + 5.35); a.yaw = 0; a.group.rotation.set(-Math.PI / 2, 0, 0, "YXZ"); a.group.position.set(CEL.x + 1.35, CEL.y + 0.62, CEL.z + 5.2); ch.sitting = false; return; }
      a.pos.set(CEL.x + s * (CEL.w / 2 - 0.42), CEL.y, CEL.z + z); a.yaw = -s * Math.PI / 2; ch.sitting = true; ch.seatRef = { cushion: 0.45, floorBelow: 0, kind: "bench" }; a.sp = 0;
    }
    F.jolt = function () { return cel ? cel.jolt : 0; };
    F.shakeCellar = function (k) { if (!cel || !F.under) return; cel.jolt = Math.max(cel.jolt, k); for (const l of cel.lamps) l.v += (rnd() < 0.5 ? -1 : 1) * k * 2.4; const n = Math.round(4 + k * 16); for (let i = 0; i < n; i++) fx.bit(CEL.x + (rnd() - 0.5) * 3.6, CEL.y + 2.35, CEL.z + (rnd() - 0.5) * 13, (rnd() - 0.5) * 0.3, -0.4, (rnd() - 0.5) * 0.3, { life: 2.2 + rnd(), s0: 0.05, s1: 0.34, color: 0x8d8070, a: 0.4, drag: 1.4, fall: 1.1 }); };
    function stepCellar(dt) {
      if (!cel || !F.under) return; cel.jolt = Math.max(0, cel.jolt - dt * 0.8); let dim = 1;
      for (const l of cel.lamps) { l.v += (-9.8 / 0.6 * l.a - l.v * 0.5) * dt; l.a = clamp(l.a + l.v * dt, -0.9, 0.9); l.p.rotation.z = l.a; const f = cel.jolt > 0.35 && Math.sin(F.t * 37 + l.ph) > 0.1 ? 0.25 : 1; l.b.material.color.setRGB(f, 0.82 * f, 0.54 * f); dim = Math.min(dim, f); }
      // the current goes with the stairs, and comes back when it feels like it
      if (cel.dark > 0) { cel.dark -= dt; const f = cel.dark < 0.9 && Math.sin(cel.dark * 41) > 0.2 ? 0.7 : 0.06; for (const l of cel.lamps) l.b.material.color.setRGB(f, 0.82 * f, 0.54 * f); dim = f; }
      cel.m.color.setScalar(dim < 0.2 ? 0.16 : dim < 1 ? 0.5 : 0.94 + 0.06 * Math.sin(F.t * 9));
      const H = F.under, shut = H.shut; cel.fall.visible = shut; if (shut) cel.fall.scale.set(1.15, Math.max(0.2, 1.7 * (1 - H.dig * 0.85)), 0.9);
      let Z = null; for (const a of H.inside) if (a.foe && !a.lying) Z = a;
      H.inside.forEach(function (a, i) { a.t += dt; const j = cel.jolt; a.sp = 0; if (a.lying) { a.group.updateMatrixWorld(true); return; } if (a.upd || (shut && i < 2)) { afoot(a, i, H, dt); return; } a.group.rotation.y = a.yaw; try { CBZ.animChar(a.char, 0, dt); } catch (e) {} a.duck = (a.duck || 0) + ((j > 0.12 ? 1 : 0) - (a.duck || 0)) * Math.min(1, dt * (j > 0.12 ? 9 : 1.1)); const ch = a.char; if (a.duck > 0.02) { ch.body.rotation.x += 0.55 * a.duck; if (ch.neck) ch.neck.rotation.x += 0.35 * a.duck; a.group.updateMatrixWorld(true); local(a, -0.16, 1.02 - 0.16 * a.duck, 0.3, _w); hand(a, "l", _w.x, _w.y, _w.z, a.duck); local(a, 0.16, 1.02 - 0.16 * a.duck, 0.3, _w); hand(a, "r", _w.x, _w.y, _w.z, a.duck); } else { if (ch.neck) { ch.neck.rotation.x += -0.12 + 0.1 * Math.sin(a.t * 0.5 + a.ph * 9); ch.neck.rotation.y += stare(a, Z) + (Z ? 0 : 0.3 * Math.sin(a.t * 0.33 + a.ph * 7)); } } });
      if (Z) amongThem(Z, H, dt);
    }

    // ---- one of theirs comes down the steps
    // every head turns, and stays turned until somebody has said something
    function stare(a, Z) { if (!Z || Z === a) return 0; const k = clamp(1 - ((Z.among || 0) - 11) / 5, 0, 1); return clamp(wrap(Math.atan2(Z.pos.x - a.pos.x, Z.pos.z - a.pos.z) - a.yaw), -1.15, 1.15) * k; }
    const COLD = [[2.2, 0, "That's one of them."], [5.4, 1, "He's shaking. Let him sit."], [8.6, -1, "Thank you."]];
    function amongThem(Z, H, dt) {
      const t0 = Z.among || 0; Z.among = t0 + dt; for (const l of COLD) if (t0 < l[0] && Z.among >= l[0]) { let n = l[1], who = n < 0 ? Z : null; if (!who) for (const b of H.inside) if (!b.foe && !b.lying) { who = b; if (n-- <= 0) break; } if (who) speak(who, l[2], { force: true }); }
    }

    // ---- the stairs buried
    /* The house over a shelter comes down across the way in. Whoever is down
       there digs from below, two at a time, and anybody in the street can dig
       from above; it is one heap, and it goes at the rate of all the hands on it. */
    function buryStair(H) {
      if (H.shut) return; H.shut = true; H.dig = 0; if (!H.heap) { H.heap = mesh(heap, null, H.mouth.x, G.groundAt(H.mouth.x, H.mouth.z), H.mouth.z); H.heap.rotation.y = H.i * 2.1; } H.heap.visible = true;
      if (F.under !== H) return; cel.dark = 2.6; F.shakeCellar(1); S.rumble(6, 2.4); for (let i = 0; i < 14; i++) fx.bit(STAIR.x + (rnd() - 0.5) * 1.4, CEL.y + 0.4 + rnd() * 1.6, STAIR.z - 0.4, (rnd() - 0.5) * 1.2, 0.2, -1.6 - rnd() * 2.2, { life: 3 + rnd() * 2, s0: 0.3, s1: 1.7, color: 0x8a7a64, a: 0.5, drag: 1.1, fall: 0.3 });
      const a = H.inside.find(function (b) { return !b.lying; }); if (a) speak(a, "It's come down on the stairs.", { force: true });
    }
    function stepStairs(dt) {
      for (const H of F.shelters) {
        if (!H.shut) continue; if (F.under !== H && H.inside.length) H.dig = Math.min(1, H.dig + dt / 70 * Math.min(2, H.inside.length));      // (they are at it down there whether you are or not)
        if (H.dig < 1) { const k = H.dig; H.heap.scale.set(1.7 - k * 0.4, 1.5 * (1 - k * 0.85), 1.6 - k * 0.4); continue; }
        H.shut = false; H.heap.visible = false; fx.dust(H.mouth.x, 1, H.mouth.z, { size: 2.2 }); const a = H.inside.find(function (b) { return !b.lying; }); if (a) speak(a, "Air! I can feel the air!", { force: true, ear: 26 });
      }
    }
    // on his feet down there: in off the stair and along to a place on the bench, or up from it (the first two) to dig
    function afoot(a, i, H, dt) {
      const ch = a.char, shut = H.shut && i < 2, n = i % 2 ? 1 : -1, tx = shut ? STAIR.x + n * 0.62 : CEL.x + n * (CEL.w / 2 - 0.42), tz = shut ? STAIR.z - 1.15 : CEL.z + benchZ(i); if (!a.upd) { a.upd = true; ch.sitting = false; ch.seatRef = null; a.kd = 0; }
      const far = Math.abs(tz - a.pos.z) > 0.6, dx = (far ? CEL.x + n * 0.3 : tx) - a.pos.x, dz = far ? Math.sign(tz - a.pos.z) : tz - a.pos.z, d = Math.hypot(dx, dz), at = !far && d < 0.12;      // (down the middle, not over the knees)
      if (!at) { const s = Math.min(d, 1.5 * dt); a.pos.x += dx / d * s; a.pos.z += dz / d * s; a.sp = 1.5; } else if (!shut) { a.upd = false; ch.kneelB = 0; seatDown(a, i); return; }
      const h = at ? Math.atan2(STAIR.x - a.pos.x, STAIR.z - a.pos.z) : Math.atan2(dx, dz); a.yaw += clamp(wrap(h - a.yaw), -dt * 6, dt * 6); a.group.rotation.y = a.yaw;
      a.kd = clamp(a.kd + (at ? dt * 2.6 : -dt * 4), 0, 1); ch.kneelB = a.kd; try { CBZ.animChar(ch, a.sp, dt); } catch (e) {} a.group.updateMatrixWorld(true);
      if (at && a.kd > 0.6) { F.scrabble(a, dt); F.digAt(H, dt * 0.4, a); }
    }
    // kneeling at a heap: down for a stone, back and round behind with it, one hand after the other
    const REACH = [["l", 0, -1], ["r", 0.5, 1]];
    F.scrabble = function (a, dt) {
      a.dc = ((a.dc == null ? a.ph || 0 : a.dc) + dt / 0.84) % 1; a.char.body.rotation.x += 0.12 + 0.07 * Math.sin(a.dc * 12.566); a.group.updateMatrixWorld(true);
      for (const q of REACH) { const u = (a.dc + q[1]) % 1, off = u < 0.55 ? Math.sin(u / 0.55 * Math.PI) : 0; local(a, q[2] * (0.16 + 0.3 * off), 0.34 + 0.42 * off, 0.62 - 0.42 * off, _w); hand(a, q[0], _w.x, _w.y, _w.z, 1); }
    };

    // ============================================================ THE NEIGHBORS
    const COATS = [0x4a4038, 0x39434f, 0x5a4a3a, 0x3c4a3e, 0x6a5444, 0x2e323a, 0x5c3f3a, 0x4b4a55];
    function civs() {
      news();
      const alive = C.roster.filter(function (p) { return p.state !== "dead"; }), n = Math.min(alive.length, PHONE ? 13 : 22);
      F.away = alive.slice(n);          // (the rest are out of the way: at the back of the shelters)
      for (let i = 0; i < n; i++) {
        const p = alive[i], L = p.home, d = L.door, side = (i % 2 ? 1 : -1); let x, z; if (i % 3 && !C.isDown(L)) { x = d.x + d.nx * 2.2 - d.nz * side * 3; z = d.z + d.nz * 2.2 + d.nx * side * 3; } else { const t = side * (14 + 34 * h01("st" + i)); x = d.x + d.nx * 2.6 - d.nz * t; z = d.z + d.nz * 2.6 + d.nx * t; if (G.lotAt(x, z, 0.6)) { x = d.x + d.nx * 2.6; z = d.z + d.nz * 2.6; } }
        // five of them are out on the square when you come round the corner of it: two talking, one going home, two by the green
        if (i < 5) { const S0 = G.gr.start(), s = Math.sin(S0.yaw), c0 = Math.cos(S0.yaw), o = [[9.5, 4.6], [10.4, 5.4], [15, -7], [21, 9], [22, 10]][i], px = S0.x + s * o[0] - c0 * o[1], pz = S0.z + c0 * o[0] + s * o[1]; if (!G.lotAt(px, pz, 0.6) && !C.blocked(px, pz)) { x = px; z = pz; } }
        const c = COATS[i % COATS.length], a = person("civilian", { variant: 40 + i, build: p.f ? "f" : "m", uniform: { torso: c, collar: c, arms: c, legs: p.f ? 0x3b3a3e : 0x2d2c30, cap: !p.f && i % 3 === 0 ? 0x3a352f : null, capKind: "flatcap" } }, x, z, { f: p.f, rec: p, temper: ["steady", "stayer", "quick", "helper", "stayer", "steady", "back", "frozen", "stayer", "helper", "quick", "stayer", "watcher"][i % 13], wake: 0.6 + h01("wk" + i) * 4.2 });
        if (!a) continue; a.state = "evening"; a.wait = i < 5 && i !== 2 ? 7 + rnd() * 5 : rnd() * 5; if (i < 5) { const m = [1, 0, 2, 4, 3][i]; a.face0 = m; } if (p.state === "hurt") { a.hp = 60; a.char.legHurt = { t: 999, sev: 0.55, side: i % 2 ? 1 : -1 }; } F.civs.push(a);
      }
    }
    /* ONE OF THEIRS. Whoever got out of a burning raider and comes down in the
       streets he was sent to burn is on his knees in his harness, and then he is
       standing there with his hands up. The warden goes and gets him; so can you. */
    const SPARE = [];
    function airmen() {
      for (let i = 0; i < (PHONE ? 1 : 2); i++) { const a = person("pilot", { variant: 120 + i, uniform: K.FLYING, beard: false }, CEL.x, CEL.z, { foe: true, temper: "steady", rec: { i: 90 + i, state: "well", home: G.LOTS[0] }, wake: 0 }); if (!a) return; a.hidden = true; a.group.visible = false; SPARE.push(a); }
      G.stream.onLand = function (x, z, yaw) { if (!G.ground || !G.inTown(x, z) || G.lotAt(x, z, 0.5)) return; const a = SPARE.pop(); if (!a) return; a.pos.set(x, G.groundAt(x, z), z); a.yaw = yaw; a.t = 0; a.hu = 0; a.state = "harness"; a.hidden = false; a.group.visible = true; F.civs.push(a); };
    }
    // the nearest person he has to be afraid of
    function captor(a) { const w = F.warden, m = G.me; if (m && !m.dead && !m.under && D2(m.pos, a.pos.x, a.pos.z) < 13) return m; return w && !w.dead && D2(w.pos, a.pos.x, a.pos.z) < 13 ? w : null; }
    function waiting(a, dt) {
      const c = captor(a); let q = c && c.pos; if (!q) { let bs = 0; for (const f of C.fires) if (f.size > bs) { bs = f.size; q = f; } } a.sp = 0; a.hu = clamp(a.hu + (c ? dt * 2.2 : -dt), 0, 1);
      if (q) a.yaw += clamp(wrap(Math.atan2(q.x - a.pos.x, q.z - a.pos.z) - a.yaw), -dt * 2.2, dt * 2.2);
      if (c && !a.gaveUp) { a.gaveUp = true; speak(a, "Don't shoot!", { force: true }); } else if (!c && !a.saw && a.t > 3) { a.saw = true; speak(a, "Look at it all."); }
      if (a.t > 45 && F.alarm) toShelter(a, 2.6);      // (nobody came: the next stick is no friend of his either)
    }
    // two people with something to say to each other stand and say it
    function facing(a, dt) { const b = a.face0 != null && F.civs[a.face0]; if (!b || b === a || b.dead || b.state !== "evening") return; const d = D2(a.pos, b.pos.x, b.pos.z); if (d > 2.6) return; const h = Math.atan2(b.pos.x - a.pos.x, b.pos.z - a.pos.z); a.yaw += clamp(wrap(h - a.yaw), -dt * 2.4, dt * 2.4); if (a.say <= 0 && b.say <= 0 && eye(a.pos) < 20 && rnd() < dt * 0.3) speak(a, EVENING[(rnd() * EVENING.length) | 0]); }
    // what there is to say the evening after depends on what was done to them the night before
    const EVENING = ["Is it tonight?", "They'll be back."];
    function news() {
      const E = EVENING, on = function (id) { const w = C.works.find(function (q) { return q.id === id; }); return !w || w.ok; };
      for (const L of G.LOTS) if (C.isDown(L) && L.building && L.building.name && E.length < 5) E.push("They hit " + (/^Cole|Savings|Terrace|Flats|Seamen/.test(L.building.name) ? "" : "the ") + L.building.name.replace(/^The /, "") + ".");
      if (!on("power")) E.push("No lights since last night."); if (!on("pump")) E.push("There's no water. None."); if (!on("fuel")) E.push("I can still smell the oil.");
      if (C.duds.some(function (d) { return d.live; })) E.push("Keep off the rope. It's still in there."); if (C.craters.length > 2) E.push("Mind the hole.");
      if (!C.log.all.houses) E.push("They missed us last night."); if (G.air.end && G.air.end.how === "baled") E.push("One came down on a parachute. He's here somewhere.");
      if (C.roster.some(function (p) { return p.state === "dead"; })) E.push("I went to see them buried.", "Nobody is left at that house.");
    }
    function toShelter(a, sp) { const H = a.H = F.shelterNear(a.pos.x, a.pos.z); if (!H) { a.state = "cower"; return; } a.state = "run"; go(a, H.mouth.x, H.mouth.z, sp); }
    function stepCiv(a, dt) {
      const ch = a.char; a.t += dt; a.say = Math.max(0, a.say - dt);
      if (a.dead || a.state === "in" || a.state === "held") return;
      if (a.air) { if (!a._ragActive) { a.air = false; a.yaw = a.group.rotation.y; a.state = a.hp <= 45 ? "down" : "stunned"; a.t = 0; } return; }
      // a bomb coming: flat, and stay flat until it is over
      const near = a.state === "down" || a.state === "enter" ? 0 : F.danger(a.pos.x, a.pos.z);
      if (near > 0) a.flat = Math.max(a.flat, 1.1); a.flat = Math.max(0, a.flat - dt); ch.pronePose = a.flat > 0; if (a.flat > 0) { a.sp = 0; pose(a, dt); return; }
      let up = false;
      switch (a.state) {
        case "evening":
          if (F.alarm && a.t > 0) { a.wake -= dt; a.sp = 0; a.path = null; if (a.wake < 1.6 && ch.neck) up = true; if (a.wake <= 0) { a.t = 0; if (a.temper === "frozen") a.state = "frozen"; else if (a.temper === "back" && !C.isDown(a.rec.home)) { a.state = "back"; const d = a.rec.home.door; go(a, d.x + d.nx * 0.8, d.z + d.nz * 0.8, 3.4); speak(a, "The tin! I left the tin!"); } else if (a.temper === "stayer" && !C.isDown(a.rec.home)) { a.state = "back"; const d = a.rec.home.door; go(a, d.x + d.nx * 0.8, d.z + d.nz * 0.8, 2.2); if (rnd() < 0.5) speak(a, "I'm not leaving my own house."); } else if (a.temper === "watcher") { a.state = "watch"; a.wait = 9 + rnd() * 8; } else toShelter(a, a.temper === "quick" ? 4.7 : a.temper === "helper" ? 3.2 : 2.5); if (a.temper === "quick" && rnd() < 0.4) speak(a, "Here they come!"); } }
          else if ((a.wait -= dt) <= 0) { if (walk(a, dt)) { a.wait = 3 + rnd() * 6; const s = a.rec.home.door, r = 4 + rnd() * 9; const x = s.x + s.nx * 2.2 + s.nz * (rnd() - 0.5) * r * 2, z = s.z + s.nz * 2.2 + s.nx * (rnd() - 0.5) * r * 2; go(a, x, z, 1.15 + a.ph * 0.3); if (rnd() < 0.16 && eye(a.pos) < 14) speak(a, EVENING[(rnd() * EVENING.length) | 0]); } } else { a.sp = 0; facing(a, dt); }
          break;
        case "watch": a.sp = 0; up = true; { const q = F.sky(a.pos); if (q) { const h = Math.atan2(q.x - a.pos.x, q.z - a.pos.z); a.yaw += clamp(wrap(h - a.yaw), -dt * 1.6, dt * 1.6); } } if ((a.wait -= dt) <= 0 || F.shaken(a, 70)) toShelter(a, 4.4); break;
        case "back": if (walk(a, dt)) { a.state = "indoors"; a.wait = a.temper === "stayer" ? 1e9 : 4; a.group.visible = false; a.hidden = true; } break;
        case "indoors": if ((a.wait -= dt) <= 0) { a.group.visible = true; a.hidden = false; if (C.isDown(a.rec.home)) { trap(a, a.rec.home); } else toShelter(a, 4.5); } else if (C.isDown(a.rec.home)) trap(a, a.rec.home); else if (a.rec.home.burnt > 0.45) outOf(a, "Fire! It's on fire!"); break;
        case "harness": a.sp = 0; ch.kneelB = clamp(Math.min(a.t / 0.35, (4.4 - a.t) / 0.5), 0, 1); if (a.t > 4.4) { ch.kneelB = 0; a.state = "wait"; a.t = 0; } break;
        case "wait": waiting(a, dt); break;
        case "led": a.hu = Math.min(1, a.hu + dt * 2.2); if (walk(a, dt) && a.H) { if (a.H.dig >= 1 && D2(a.pos, a.H.mouth.x, a.H.mouth.z) < 2.2) { a.state = "enter"; a.path = null; a.k = 0; } else { toShelter(a, 1.5); if (a.H) a.state = "led"; } } break;
        case "frozen": a.sp = 0; ch.pose = "coverHead"; if (a.t > 3 && a.say <= 0 && eye(a.pos) < 26 && rnd() < dt * 0.14) speak(a, ["I can't. I can't.", "Make it stop.", "My legs won't go."][(rnd() * 3) | 0]); { const h = F.civs.find(function (b) { return b !== a && !b.dead && b.temper === "helper" && b.state === "run" && D2(b.pos, a.pos.x, a.pos.z) < 4; }); if (h) { speak(h, "Come on. With me."); ch.pose = null; toShelter(a, 3.2); } } break;
        case "follow": ch.pose = null; { const p = G.me.pos, d = D2(a.pos, p.x, p.z); if (d > 1.7) { heel(a, p.x, p.z, Math.min(4.8, 1.2 + d)); walk(a, dt); } else a.sp = 0; const H = F.shelterNear(a.pos.x, a.pos.z); if (H && D2(a.pos, H.mouth.x, H.mouth.z) < 6) { toShelter(a, 3.4); F.saved++; } } break;
        case "cower": a.sp = 0; ch.pose = "coverHead"; break;
        case "stunned": a.sp = 0; ch.pose = "coverHead"; if (a.t > 2.6) { ch.pose = null; toShelter(a, 4.8); } break;
        case "run": {
          ch.pose = null;
          if (a.temper === "helper" && !a.helping) { const w = F.civs.find(function (b) { return b.state === "down" && !b.helper && !b.dead && D2(b.pos, a.pos.x, a.pos.z) < 30; }); if (w) { w.helper = a; a.helping = w; a.state = "toHurt"; go(a, w.pos.x, w.pos.z, 4.6); break; } }
          if (walk(a, dt) && a.H) { if (a.H.dig >= 1 && D2(a.pos, a.H.mouth.x, a.H.mouth.z) < 2.2) { a.state = "enter"; a.path = null; a.k = 0; } else toShelter(a, a.want); } break; }
        case "toHurt": { const w = a.helping; if (!w || w.dead || w.state !== "down") { a.helping = null; toShelter(a, 3.6); break; } if (walk(a, dt) || D2(a.pos, w.pos.x, w.pos.z) < 1.1) { a.sp = 0; a.path = null; a.state = "tend"; a.k = 0; speak(a, "Hold still. Hold still."); } break; }
        case "tend": { const w = a.helping; a.sp = 0; a.k += dt; if (!w || w.dead || w.state !== "down") { ch.kneelB = 0; a.helping = null; toShelter(a, 3.6); break; } a.yaw = Math.atan2(w.pos.x - a.pos.x, w.pos.z - a.pos.z); ch.kneelB = clamp(a.k / 0.5, 0, 1); w.bleed = Math.max(0, w.bleed - dt * 1.5); if (a.k > 9) { ch.kneelB = 0; a.helping = null; w.helper = null; w.state = "limp"; w.char.sitting = false; w.char.seatRef = null; w.char.legHurt = { t: 999, sev: 0.7, side: 1 }; w.H = F.shelterNear(w.pos.x, w.pos.z); if (w.H) go(w, w.H.mouth.x, w.H.mouth.z, 1.5); a.state = "escort"; a.ward = w; } break; }
        case "limp": if (walk(a, dt)) { if (a.H && a.H.dig >= 1 && D2(a.pos, a.H.mouth.x, a.H.mouth.z) < 2.2) { a.state = "enter"; a.k = 0; } else toShelter(a, 1.5); } break;
        case "escort": { const w = a.ward; if (!w || w.dead || w.state === "in" || w.state === "enter") { toShelter(a, 3); break; } local(w, 0.62, 0, -0.1, _w); heel(a, _w.x, _w.z, 2.4); walk(a, dt); if (D2(a.pos, _w.x, _w.z) < 0.6) a.yaw += clamp(wrap(w.yaw - a.yaw), -dt * 4, dt * 4); a.arm = w; break; }
        case "enter": {      // down the stair: he goes under the hood a step at a time
          const H = a.H; a.k += dt; const dx = H.down.x - a.pos.x, dz = H.down.z - a.pos.z, d = Math.hypot(dx, dz); a.yaw += clamp(wrap(Math.atan2(dx, dz) - a.yaw), -dt * 7, dt * 7); a.sp = a.temper === "quick" ? 2.6 : 1.7; if (d > 0.1) { const s = Math.min(d, a.sp * dt); a.pos.x += dx / d * s; a.pos.z += dz / d * s; } a.pos.y = G.groundAt(a.pos.x, a.pos.z) - clamp((1.9 - d) * 0.75, 0, 1.4); if (d < 0.25 || a.k > 3) shelterIn(a, H); break; }
        case "down": {       // he sits where he fell, both hands on it
          a.sp = 0; ch.pose = null; ch.sitting = true; if (!ch.seatRef) ch.seatRef = { cushion: 0.1, floorBelow: 0, kind: "floor" }; a.bleed += dt; if (a.say <= 0 && eye(a.pos) < 60 && rnd() < dt * 0.5) speak(a, ["Help!", "My leg.", "Over here!", "Please."][(rnd() * 4) | 0], { ear: 40 }); if (a.bleed > 130) die(a, null); break; }
        case "trapped": buried(a, dt); return;
        case "out": if (walk(a, dt)) { a.sp = 0; if ((a.wait = (a.wait || 0) - dt) <= 0) { a.wait = 5 + rnd() * 8; const L = a.rec.home; up = true; a.yaw = Math.atan2(L.cx - a.pos.x, L.cz - a.pos.z); } if (C.isDown(a.rec.home)) ch.pose = "gasp"; } break;
      }
      if (pose(a, dt)) {
        if (up && ch.neck) { ch.neck.rotation.x -= 0.42; }
        if (a.state === "harness") { const q = Math.sin(a.t * 9) * 0.05, k = ch.kneelB; for (const r of REACH) { local(a, r[2] * (0.1 + q * r[2]), 0.92 - 0.1 * k + q, 0.24, _w); hand(a, r[0], _w.x, _w.y, _w.z, k); } }
        else if (a.hu > 0.02 && (a.state === "wait" || a.state === "led")) { const on = a.state === "led" ? 1 : 0; a.onHead = (a.onHead || 0) + (on - (a.onHead || 0)) * Math.min(1, dt * 5); for (const r of REACH) { local(a, r[2] * (0.36 - 0.2 * a.onHead), 1.74, 0.16 - 0.16 * a.onHead, _w); hand(a, r[0], _w.x, _w.y, _w.z, a.hu); } }
        else if (a.state === "down") { local(a, 0.1, 0.24, 0.42, _w); hand(a, "r", _w.x, _w.y, _w.z, 1); local(a, 0.02, 0.24, 0.52, _w); hand(a, "l", _w.x, _w.y, _w.z, 1); ch.body.rotation.x += 0.14 + 0.05 * Math.sin(a.t * 3.1); }
        else if (a.state === "tend") { const w = a.helping; if (w) { const q = Math.sin(a.t * 4) * 0.04; hand(a, "l", w.pos.x + Math.sin(w.yaw) * 0.45, w.pos.y + 0.24 + q, w.pos.z + Math.cos(w.yaw) * 0.45, 1); hand(a, "r", w.pos.x + Math.sin(w.yaw) * 0.55, w.pos.y + 0.24 - q, w.pos.z + Math.cos(w.yaw) * 0.55, 1); } }
        else if (a.state === "escort" && a.ward && D2(a.pos, a.ward.pos.x, a.ward.pos.z) < 1.0) { const w = a.ward; hand(a, "l", w.pos.x - Math.sin(w.yaw) * 0.16, w.pos.y + 1.02, w.pos.z - Math.cos(w.yaw) * 0.16, 0.9); }
      }
    }
    // out of a house that has been hit or is alight, with dust on him and no hat
    function outOf(a, what) { const d = a.rec.home.door; a.hidden = false; a.group.visible = true; a.pos.set(d.x + d.nx * 0.6, 0, d.z + d.nz * 0.6); a.pos.y = G.groundAt(a.pos.x, a.pos.z); a.yaw = Math.atan2(d.nx, d.nz); a.temper = "quick"; a.t = 0; fx.dust(a.pos.x, 1.2, a.pos.z, { size: 2.5 }); toShelter(a, 4.4); speak(a, what, { force: true }); }
    function shelterIn(a, H) { if (a.state === "in") return; a.state = "in"; a.hidden = true; a.group.visible = false; a.path = null; a.char.pose = null; a.char.legHurt = null; H.inside.push(a); if (F.under !== H) return; if (a.lying) { seatDown(a, H.inside.length - 1); return; } a.hidden = false; a.group.visible = true; a.char.sitting = false; a.char.seatRef = null; a.pos.set(STAIR.x, CEL.y, STAIR.z - 0.5); a.yaw = Math.PI; a.kd = 0; a.upd = true; }
    F.shelterIn = shelterIn;
    // who is about to be hit: a bomb that will land near him within the time it takes to go down
    F.danger = function (x, z) { let k = 0; for (const b of C.falling) { if (!b.on || !b.land) continue; const left = b.land.t - b.t; if (left > 1.5) continue; const d = Math.hypot(b.land.x - x, b.land.z - z); if (d < 42) k = Math.max(k, 1 - d / 42); } return k; };
    F.sky = function (p) { let b = null, bd = 2200; for (const a of G.targets) { if (!a.up) continue; const d = Math.hypot(a.pos.x - p.x, a.pos.y, a.pos.z - p.z); if (d < bd) { bd = d; b = a.pos; } } return b; };
    let lastBang = { x: 0, z: 0, t: -99 }; F.shaken = function (a, r) { return F.t - lastBang.t < 0.5 && D2(a.pos, lastBang.x, lastBang.z) < r; };
    function die(a, at) {
      if (a.dead) return; a.dead = true; a.hp = 0; if (a.rec) a.rec.state = "dead"; const ch = a.char; ch.pose = null; ch.kneelB = 0; ch.crouch = false; ch.pronePose = false; ch.sitting = false; ch.seatRef = null; a.path = null; if (a.helper) { a.helper.helping = null; }
      const dx = at ? a.pos.x - at.x : 0, dz = at ? a.pos.z - at.z : 1, d = Math.hypot(dx, dz) || 1; let ok = false; try { ok = CBZ.cityRagdoll && CBZ.cityRagdoll(a, { x: a.pos.x, y: a.pos.y + 0.9, z: a.pos.z }, { x: dx / d, y: 0.4, z: dz / d }, at ? 1.7 : 0.5); } catch (e) {} if (!ok) a.fallT = 0;
    }
    F.die = die;
    // what a blast does to the people round it; G's hurt() comes here
    F.hurt = function (a, dmg, at) {
      if (a.dead || a.hidden) return; const cover = a.flat > 0 ? 0.45 : 1; dmg *= cover; a.hp -= dmg; const dx = a.pos.x - at.x, dz = a.pos.z - at.z, d = Math.hypot(dx, dz) || 1;
      if (a.hp <= 0) { die(a, at); return; }
      if (a.helping) { a.helping.helper = null; a.helping = null; } a.char.kneelB = 0;      // (whoever he was kneeling by is somebody else's now)
      if (a.state === "down" || a.state === "trapped" || a.crew) return;
      if (a.hp <= 45) { a.bleed = 0; a.path = null; a.state = "down"; a.char.pronePose = false; a.flat = 0; a.char.seatRef = null; }
      if (dmg > 14 && a.flat <= 0) { const v = clamp(dmg / 14, 1.5, 6); a.char.sitting = false; let ok = false; try { ok = CBZ.ragdollThrow && CBZ.ragdollThrow(a, { vx: dx / d * v, vy: 1.4 + v * 0.45, vz: dz / d * v }, { x: a.pos.x, y: a.pos.y + 0.8, z: a.pos.z }); } catch (e) {} if (ok) a.air = true; }
    };

    // ---- under the bricks
    function trap(a, L) {
      // not everybody under a house can be dug for
      if (a.temper === "stayer" && h01("ut" + a.rec.i + L.hits) < 0.3) { a.dead = true; a.hidden = true; a.group.visible = false; a.rec.state = "dead"; a.fallT = 2; return; }
      const d = L.door, k = h01("tr" + a.rec.i) - 0.5; a.pos.x = d.x + d.nx * 2.6 - d.nz * k * 7; a.pos.z = d.z + d.nz * 2.6 + d.nx * k * 7; a.pos.y = G.groundAt(a.pos.x, a.pos.z) - 0.98; a.group.visible = true; a.hidden = false; a.state = "trapped"; a.dig = 0; a.air0 = 0; a.yaw = Math.atan2(d.nx, d.nz); a.char.pose = null; a.char.sitting = false; a.heap = mesh(heap, null, a.pos.x, G.groundAt(a.pos.x, a.pos.z), a.pos.z); a.heap.rotation.y = k * 9; F.trapped.push(a);
    }
    F.trap = trap;
    function buried(a, dt) {
      a.sp = 0; a.air0 += dt; const gy = G.groundAt(a.pos.x, a.pos.z), k = clamp(a.dig, 0, 1); a.pos.y = gy - 0.98 + k * 0.55; a.heap.scale.set(1 - k * 0.35, Math.max(0.12, 1 - k * 0.85), 1 - k * 0.35);
      if (eye(a.pos) < 50) { a.kn = (a.kn || 0) - dt; if (a.kn <= 0) { a.kn = 1.5 + rnd() * 1.6; for (let i = 0; i < 3; i++) S.clink(eye(a.pos) + i * 2); } if (a.say <= 0 && rnd() < dt * 0.3) speak(a, k > 0.5 ? "I can see you!" : "Down here!", { ear: 34, headY: 1.2 }); }
      if (pose(a, dt)) { const w = Math.sin(a.t * 3.4) * 0.12; hand(a, "r", a.pos.x + w, gy + 0.72 + k * 0.5, a.pos.z + 0.1, 1); hand(a, "l", a.pos.x - 0.25, gy + 0.32 + k * 0.4, a.pos.z + 0.25, 1); }
      if (a.dig >= 1) { a.state = "down"; a.bleed = 20; a.hp = 40; a.pos.y = gy; local(a, 0, 0, 1.5, _w); a.pos.x = _w.x; a.pos.z = _w.z; a.char.seatRef = null; F.dug++; F.trapped.splice(F.trapped.indexOf(a), 1); speak(a, "God bless you.", { force: true }); }
      else if (a.air0 > 105) { a.dead = true; if (a.rec) a.rec.state = "dead"; a.group.visible = false; a.heap.scale.set(1, 1, 1); F.trapped.splice(F.trapped.indexOf(a), 1); }
    }
    /* One pull at a heap: a stone comes off it and goes behind. o is a man under
       the bricks or a buried stair (heavy: how many seconds of one pair of hands). */
    F.digAt = function (o, dt, who) {
      const p = who.pos.y < CEL.y + 5 ? STAIR : o.pos; o.dig = Math.min(1, o.dig + dt / (o.heavy || 7.5)); who.stone = (who.stone || 0) - dt; if (who.stone > 0) return; who.stone = 0.42; S.dig();
      const x = p.x, z = p.z, y = (p === STAIR ? CEL.y : G.groundAt(x, z)) + 0.6; fx.bit(x, y, z, (who.pos.x - x) * 1.6 + (rnd() - 0.5) * 2, 2.4, (who.pos.z - z) * 1.6 + (rnd() - 0.5) * 2, STONE); fx.bit(x, y, z, 0, 0.6, 0, GRIT);
    };
    const STONE = { life: 0.9, s0: 0.16, s1: 0.15, color: 0x6e4b3c, a: 1, drag: 0.1, fall: 60 }, GRIT = { life: 1.2, s0: 0.3, s1: 1.1, color: 0x8a7a64, a: 0.35, drag: 1.5 };

    // ============================================================ THE GUN CREWS
    const KH = { legs: 0x4b4a38, torso: 0x54523c, collar: 0x54523c, arms: 0x54523c, shoes: 0x1d1a17, cap: 0x4a4d3a, capKind: "pasgt", belt: 0x33301f };
    const clipGeo = (function () { const L = []; for (let r = 0; r < 4; r++) L.push(K.cyl(0.026, 0.026, 0.34, 0, 0, -0.105 + r * 0.07, 0xb08d3c, null, 8), K.cyl(0.004, 0.026, 0.1, 0, 0.22, -0.105 + r * 0.07, 0x7e1d18, null, 8)); L.push(K.box(0.05, 0.06, 0.3, 0, -0.14, 0, 0x4a4d48)); return K.merge(L); })(), tubeGeo = K.merge([K.cyl(0.055, 0.055, 1.15, 0, 0, 0, 0x33382f, "x", 10), K.box(0.16, 0.12, 0.14, 0, -0.02, -0.06, 0x24271f), K.cyl(0.03, 0.03, 0.08, 0, 0.0, -0.15, 0x101010, "z", 8), K.cyl(0.06, 0.06, 0.05, -0.53, 0, 0.04, 0x9fb4bc, "z", 10), K.cyl(0.06, 0.06, 0.05, 0.53, 0, 0.04, 0x9fb4bc, "z", 10)]);
    function gunCrew(g) {
      const n = PHONE && g.i > 2 ? 2 : 3, U = function (v) { return { variant: 70 + g.i * 3 + v, uniform: KH, beard: false }; }; g.feed = 12; g.crew = []; g.clips = 60;
      const lay = person("soldier", U(0), g.x, g.z + 1, { crew: g, job: "layer" }), load = person("soldier", U(1), g.x + 2.4, g.z, { crew: g, job: "loader" }), rng = n > 2 ? person("soldier", U(2), g.x - 2.5, g.z - 1, { crew: g, job: "range" }) : null;
      for (const a of [lay, load, rng]) if (a) { a.state = "gun"; g.crew.push(a); F.crews.push(a); }
      load.clip = mesh(clipGeo); load.clip.visible = false; load.ck = rnd() * 1.5; load.ang = 1.2; load.rad = 2.45; if (rng) { rng.tube = mesh(tubeGeo); rng.tube.castShadow = false; } g.layer = lay; g.loader = load; g.range = rng;
      const wall = []; for (let i = 0; i < 9; i++) { const t = Math.PI / 2 + 0.75 + i * (Math.PI * 2 - 1.5) / 8; wall.push(micro.addBoxCollider(g.x + Math.cos(t) * 3.9, 0.55, g.z + Math.sin(t) * 3.9, 2.3, 1.1, 0.8, { yaw: -t + Math.PI / 2 })); } g.wall = wall; micro.addBoxCollider(g.x, 0.8, g.z, 1.1, 1.6, 1.1, {});
    }
    const CHEST = Math.PI / 2 - 1.25;      // the open chest, where the scene layer stands it
    function stepCrew(a, dt) {
      const g = a.crew; a.t += dt; a.say = Math.max(0, a.say - dt); if (a.dead) return; if (a.air) { if (!a._ragActive) { a.air = false; a.state = "gun"; } return; }
      const ch = a.char, on = F.alarm && !F.clear && g.ok, duck = F.danger(a.pos.x, a.pos.z) > 0.25; a.dk = clamp((a.dk || 0) + (duck ? dt * 5 : -dt * 1.8), 0, 1);
      if (!g.ok && !a.quit) { a.quit = true; ch.sitting = false; ch.seatRef = null; if (a.clip) a.clip.visible = false; if (a.tube) a.tube.visible = false; a.state = "run"; a.temper = "quick"; a.rec = { state: "well", home: G.LOTS[0], i: 99 }; ch.crouch = false; }
      if (a.quit) { const c = a.crew; a.crew = null; stepCiv(a, dt); a.crew = c; if (a.state === "run" && !a.path) toShelter(a, 4.6); return; }
      const sy = Math.sin(g.yaw), cy = Math.cos(g.yaw);
      if (a.job === "layer") {
        const s = G.me && G.me.gun === g ? -1 : 1;         // (he gives you the right-hand seat)
        a.pos.set(g.x + s * -0.78 * cy + sy * -0.6, g.gy + 1.05 - 0.45, g.z - s * -0.78 * sy + cy * -0.6); a.yaw = g.yaw; ch.sitting = true; if (!ch.seatRef) ch.seatRef = { cushion: 0.47, floorBelow: 0, kind: "stool" }; a.sp = 0; a.wheel = (a.wheel || 0) + (g.dA || 0) * dt * 5;
        if (pose(a, dt)) { ch.body.rotation.x += 0.12 + a.dk * 0.5; const x = s * -0.66, wy = 0.58 + 1.05, wz = -0.22, c = Math.cos(a.wheel) * 0.13, d = Math.sin(a.wheel) * 0.13; const W = function (lx, ly, lz, arm) { hand(a, arm, g.x + lx * cy + sy * lz, g.gy + ly, g.z - lx * sy + cy * lz, 1); }; W(x - 0.04, wy + d, wz + c, "l"); W(x + 0.06, wy - d * 0.6, wz - c * 0.6, "r"); }
        return;
      }
      if (a.job === "range") {
        const q = g.mark && g.mark.up ? g.mark.pos : F.sky(a.pos); const base = g.yaw + Math.PI + 0.75; a.pos.set(g.x + Math.sin(base) * 2.55, g.gy, g.z + Math.cos(base) * 2.55); let el = 0.5; if (q) { const dx = q.x - a.pos.x, dz = q.z - a.pos.z; a.yaw += clamp(wrap(Math.atan2(dx, dz) - a.yaw), -dt * 2.2, dt * 2.2); el = clamp(Math.atan2(q.y - a.pos.y, Math.hypot(dx, dz)), 0, 1.25); } a.el = (a.el || 0) + (el - (a.el || 0)) * Math.min(1, dt * 4); a.sp = 0; ch.crouch = a.dk > 0.4;
        const see = on && q; a.eyeK = clamp((a.eyeK || 0) + (see && !ch.crouch ? dt * 2.4 : -dt * 2), 0, 1); const ok = pose(a, dt); if (ok && ch.neck) { ch.neck.rotation.x -= a.el * 0.55 * a.eyeK; ch.body.rotation.x -= a.el * 0.3 * a.eyeK; a.group.updateMatrixWorld(true); }
        const hy = 1.0 + 0.53 * a.eyeK, hf = 0.3; local(a, 0, hy, hf, _w); a.tube.position.copy(_w); a.tube.rotation.set(-a.el * a.eyeK, a.yaw, 0, "YXZ"); a.tube.visible = !a.hidden && eye(a.pos) < 90;
        if (ok) { local(a, 0.3, hy - 0.03, hf - 0.02, _w); hand(a, "r", _w.x, _w.y, _w.z, 1); local(a, -0.3, hy - 0.03, hf - 0.02, _w); hand(a, "l", _w.x, _w.y, _w.z, 1); }
        if (see && a.say <= 0 && G.me && D2(G.me.pos, g.x, g.z) < 9) { const m = Math.hypot(q.x - a.pos.x, q.y - a.pos.y, q.z - a.pos.z); if (rnd() < dt * 0.4) speak(a, m < 420 ? "Four hundred! Fire!" : ["Five", "Six", "Seven", "Eight", "Nine"][clamp(Math.round(m / 100) - 5, 0, 4)] + " hundred!"); }
        return;
      }
      // THE LOADER: down to the chest, two hands under a clip, round to the
      // breech, up and into the guide, a shove with the heel of the hand, back.
      const room = g.feed <= 12 && g.clips > 0 && on && a.dk < 0.5, br = Math.atan2(Math.cos(g.yaw + Math.PI), Math.sin(g.yaw + Math.PI)) + 0.55, ck = a.ck; if (room || (ck > 0.02 && ck < 2.35)) a.ck += dt * (F.hurry || 1); if (a.ck >= 2.4) { a.ck = 0; a.in = false; if (!room) a.ck = 0.01; }
      const u = a.ck, S1 = function (p, q) { const k = clamp((u - p) / (q - p), 0, 1); return k * k * (3 - 2 * k); }, there = S1(0.62, 1.15) * (1 - S1(1.75, 2.3)), stoop = S1(0.02, 0.3) * (1 - S1(0.45, 0.75)), lift = S1(1.0, 1.42) * (1 - S1(1.6, 1.8)), push = S1(1.42, 1.6);
      const ta = CHEST + wrap(br - CHEST) * there, tr = 2.5 + (1.32 - 2.5) * there; const da = clamp(wrap(ta - a.ang), -dt * 4.4, dt * 4.4); a.ang = wrap(a.ang + da); a.rad += (tr - a.rad) * Math.min(1, dt * 9); const nx = g.x + Math.cos(a.ang) * a.rad, nz = g.z + Math.sin(a.ang) * a.rad; a.sp += (Math.hypot(nx - a.pos.x, nz - a.pos.z) / Math.max(dt, 1e-3) - a.sp) * Math.min(1, dt * 12); a.pos.set(nx, g.gy, nz);
      const cxz = _w.set(g.x + Math.cos(CHEST) * 3.2, g.gy + 0.36, g.z + Math.sin(CHEST) * 3.2), mz = C.muzzle && _s.set(g.x - sy * 0.25, g.gy + 1.05 + 0.75 + 0.42, g.z - cy * 0.25); const face = there > 0.5 ? Math.atan2(g.x - nx, g.z - nz) : Math.atan2(cxz.x - nx, cxz.z - nz); a.yaw += clamp(wrap(face - a.yaw), -dt * 8, dt * 8); ch.crouch = stoop > 0.35 || a.dk > 0.4;
      const hx = cxz.x, hy0 = cxz.y, hz = cxz.z; const ok = pose(a, dt); if (ok && stoop > 0.05) { ch.body.rotation.x += 0.42 * stoop; a.group.updateMatrixWorld(true); }
      // the clip is wherever the two hands have it
      const have = u > 0.36 && u < 1.62; local(a, 0, 1.05 + 0.1 * Math.sin(a.t * 6) * there, 0.36, _v); const k1 = S1(0.36, 0.72), px = hx + (_v.x - hx) * k1, py = hy0 + (_v.y - hy0) * k1, pz = hz + (_v.z - hz) * k1; const gx = px + (mz.x - px) * lift, gy = py + (mz.y + 0.18 * (1 - push) - py) * lift, gz = pz + (mz.z - pz) * lift; a.clip.visible = have && !a.hidden; a.clip.position.set(gx, gy, gz); a.clip.rotation.set(0, g.yaw * lift + a.yaw * (1 - lift), 0);
      if (ok && u > 0.1 && u < 1.75) { const r = S1(0.1, 0.36), cx = Math.cos(a.yaw) * 0.08, sx = Math.sin(a.yaw) * 0.08; hand(a, "l", gx + cx, gy - 0.1, gz - sx, r); hand(a, "r", gx - cx, gy + (push > 0.1 && lift > 0.5 ? 0.24 : -0.08), gz + sx, r); }
      if (u > 1.58 && !a.in) { a.in = true; g.feed += 4; g.clips--; S.clink(eye(a.pos)); }
    }
    F.crewHurt = function (g) { for (const a of g.crew) if (!a.dead) F.hurt(a, 40 + 90 * h01("ch" + a.ph + g.i), { x: g.x + 1, z: g.z }); };

    // ============================================================ THE WARDEN AND HIS SIREN
    const drum = K.merge([K.cyl(0.2, 0.2, 0.34, 0, 0, 0, 0x8b1d18, "x", 14), K.cyl(0.15, 0.22, 0.12, -0.23, 0, 0, 0x6a1512, "x", 14), K.box(0.05, 0.05, 0.3, 0.2, 0, 0, 0x3a3d40)]), legsG = K.merge([0, 1, 2].map(function (i) { const a = i * 2.094; return K.box(0.045, 1.05, 0.045, Math.cos(a) * 0.24, 0.5, Math.sin(a) * 0.24, 0x3a3d40, Math.sin(a) * -0.42 * -1, 0, Math.cos(a) * 0.42); })), crankG = K.merge([K.box(0.03, 0.24, 0.03, 0.24, 0.11, 0, 0x9a9da0), K.cyl(0.018, 0.018, 0.13, 0.3, 0.22, 0, 0x5a4630, "x", 8)]);
    function warden() {
      const sq = C.guns[0] || { x: 0, z: G.townRect.minZ + 100 }; let x = sq.x + 8.5, z = sq.z + 6.5; const g = new THREE.Group(); g.position.set(x, G.groundAt(x, z), z); CBZ.scene.add(g); mesh(legsG, g); mesh(drum, g, 0, 1.08, 0); const c = mesh(crankG, g, 0, 1.08, 0);
      const NAVY = 0x20262f, a = person("officer", { variant: 7, uniform: { legs: NAVY, torso: NAVY, collar: NAVY, arms: NAVY, cap: 0x2c2f33, capKind: "pasgt", shoes: 0x141414, belt: 0x8a8578 }, beard: false }, x + 0.42, z - 0.52, { job: "warden", yaw: 0.0 }); a.state = "crank"; a.siren = { x: x, z: z, crank: c, a: 0, w: 0 }; F.warden = a;
    }
    function stepWarden(a, dt) {
      a.t += dt; a.say = Math.max(0, a.say - dt); if (a.dead) return; if (a.air) { if (!a._ragActive) { a.air = false; } return; } const Q = a.siren, ch = a.char, flat = F.danger(a.pos.x, a.pos.z) > 0.1; a.flat = flat ? 1.2 : Math.max(0, a.flat - dt); ch.pronePose = a.flat > 0; if (a.flat > 0) { a.sp = 0; pose(a, dt); return; }
      if (a.state === "wave" || a.state === "round" || (a.state === "crank" && Q.w < 0.3 && F.alarm)) for (const b of F.civs) if (b.foe && b.state === "wait" && !b.dead && D2(b.pos, a.pos.x, a.pos.z) < 180) { a.hold = b; a.state = "fetch"; go(a, b.pos.x, b.pos.z, 3.8); break; }
      if (a.state === "crank") { const turn = (F.alarm && F.alarmT < 24) || F.clear; Q.w += ((turn ? 8.4 : 0) - Q.w) * Math.min(1, dt * (turn ? 0.7 : 1.2)); Q.a += Q.w * dt; Q.crank.rotation.x = Q.a; a.sp = 0; const hx = Q.x, hz = Q.z; a.yaw = Math.atan2(hx - a.pos.x, hz - a.pos.z) + 0.3; const ok = pose(a, dt); if (ok) { const y = 1.08 + Math.cos(Q.a) * 0.22, f = Math.sin(Q.a) * 0.22; ch.body.rotation.x += 0.2 + Math.sin(Q.a) * 0.09 * Math.min(1, Q.w / 4); a.group.updateMatrixWorld(true); hand(a, "r", hx + 0.31, G.groundAt(hx, hz) + y, hz + f, 1); hand(a, "l", hx + 0.05, G.groundAt(hx, hz) + 1.3, hz, Q.w > 0.6 || turn ? 1 : 0); }
        if (F.alarm && !F.clear && F.alarmT > 24) { a.state = "round"; } }
      else if (a.state === "round") { if (walk(a, dt)) { const H = F.shelterNear(a.pos.x, a.pos.z); if (!H) { a.state = "crank"; } else if (D2(a.pos, H.mouth.x, H.mouth.z) > 4) { go(a, H.mouth.x + Math.sin(H.yaw) * 0.6 + Math.cos(H.yaw) * 1.5, H.mouth.z + Math.cos(H.yaw) * 0.6 - Math.sin(H.yaw) * 1.5, 3.2); } else { a.state = "wave"; a.H = H; } } pose(a, dt); }
      else if (a.state === "wave") { a.sp = 0; const c = F.civs.find(function (b) { return !b.dead && (b.state === "run" || b.state === "follow" || b.state === "limp") && D2(b.pos, a.pos.x, a.pos.z) < 45; }), tgt = c ? c.pos : G.me && D2(G.me.pos, a.pos.x, a.pos.z) < 26 ? G.me.pos : null; if (tgt) a.yaw += clamp(wrap(Math.atan2(tgt.x - a.pos.x, tgt.z - a.pos.z) - a.yaw), -dt * 3, dt * 3); a.wv = clamp((a.wv || 0) + (tgt ? dt * 2 : -dt * 2), 0, 1); const ok = pose(a, dt); if (ok && a.wv > 0.02) { const w = Math.sin(a.t * 5.2); local(a, 0.34, 1.5 + w * 0.2, 0.34 - w * 0.16, _w); hand(a, "r", _w.x, _w.y, _w.z, a.wv); } if (tgt && a.say <= 0) speak(a, ["This way! Inside!", "Down the steps!", "Move! Move!"][(rnd() * 3) | 0], { ear: 30 }); if (F.clear) { a.state = "round2"; go(a, Q.x + 0.42, Q.z - 0.52, 1.6); } }
      else if (a.state === "fetch") { const Z = a.hold; if (Z.dead || Z.state !== "wait") a.state = "round"; else if (walk(a, dt) || D2(a.pos, Z.pos.x, Z.pos.z) < 2.2) { a.sp = 0; a.path = null; speak(a, "Hands on your head. Walk.", { force: true }); toShelter(Z, 1.5); if (Z.H) Z.state = "led"; a.state = "march"; } pose(a, dt); }
      else if (a.state === "march") {      // a pace behind him with a hand on his shoulder
        const Z = a.hold; if (Z.dead || Z.state !== "led") { a.state = "round"; a.path = null; pose(a, dt); return; } local(Z, 0.3, 0, -0.72, _w); const d = D2(a.pos, _w.x, _w.z); if (d > 0.25) heel(a, _w.x, _w.z, d > 2 ? 3 : 1.9); else a.path = null; walk(a, dt); if (d < 0.6) a.yaw += clamp(wrap(Z.yaw - a.yaw), -dt * 5, dt * 5);
        if (pose(a, dt) && d < 0.7) { local(Z, 0.2, 1.42, -0.06, _w); hand(a, "r", _w.x, _w.y, _w.z, clamp(1.5 - d * 2, 0, 1)); } if (a.say <= 0 && rnd() < dt * 0.12) speak(a, "Keep walking.");
      }
      else if (a.state === "round2") { if (walk(a, dt)) a.state = "crank"; pose(a, dt); }
    }

    // ============================================================ THE ENGINE AND ITS THREE
    const FD = { legs: 0x23272d, torso: 0x23272d, collar: 0x23272d, arms: 0x23272d, shoes: 0x15130f, cap: 0x17181a, capKind: "firehat", belt: 0x7a5a2a };
    const truckG = (function () { const R = 0x8b1d18, L = [K.box(2.1, 0.3, 6.2, 0, 0.78, 0, 0x1d1e20), K.box(2.0, 1.0, 1.5, 0, 1.45, 2.3, R), K.box(1.9, 0.7, 1.3, 0, 2.2, 1.0, 0x1a2126), K.box(2.0, 0.08, 1.5, 0, 2.6, 1.0, R), K.box(2.1, 0.95, 3.4, 0, 1.4, -1.4, R), K.box(1.7, 0.1, 3.2, 0, 1.92, -1.4, 0x6a4d30), K.box(2.2, 0.08, 0.5, 0, 0.62, -3.2, 0x8a8f88), K.box(1.2, 0.6, 0.14, 0, 1.2, 3.1, 0x9a9da0), K.cyl(0.16, 0.16, 0.12, 0, 2.0, 3.0, 0xc9a24a, "z", 12)]; for (const x of [-0.95, 0.95]) for (const z of [-2.0, 2.1]) L.push(K.cyl(0.52, 0.52, 0.34, x, 0.52, z, 0x131415, "x", 16), K.cyl(0.24, 0.24, 0.36, x, 0.52, z, 0x8b1d18, "x", 10)); for (const x of [-0.75, 0.75]) L.push(K.box(0.07, 0.1, 5.4, x, 2.5, -0.6, 0xb8955a)); for (let i = 0; i < 11; i++) L.push(K.box(1.5, 0.05, 0.06, 0, 2.5, -3.1 + i * 0.5, 0xb8955a)); L.push(K.cyl(0.3, 0.3, 0.5, 1.12, 1.25, -1.6, 0x9a9da0, "x", 14), K.box(0.1, 0.5, 0.5, 1.08, 1.25, -0.6, 0xc9a24a)); return K.merge(L); })();
    const HN = 26, hoseIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 7).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x6e6044 }), HN); hoseIM.count = 0; hoseIM.frustumCulled = false; CBZ.scene.add(hoseIM);
    const nozG = K.merge([K.cyl(0.02, 0.055, 0.5, 0, 0, 0.25, 0xc9a24a, "z", 10), K.cyl(0.07, 0.07, 0.1, 0, 0, 0, 0x8a6a2a, "z", 10)]);
    function engine() {
      const g = C.guns[0] || { x: 0, z: 0 }, x = G.NAV.xs[1] || 0, z = G.NAV.zs[G.NAV.zs.length - 2] || 0; const root = new THREE.Group(); CBZ.scene.add(root); mesh(truckG, root); const E = F.fire = { root: root, x: x, z: z, yaw: 0, v: 0, path: null, men: [], state: "wait", t: 0, target: null, water: 0, noz: mesh(nozG), up: true }; E.noz.visible = false;
      for (let i = 0; i < 3; i++) { const a = person("worker", { variant: 95 + i, uniform: FD, beard: false }, x + 2, z - 1 + i, { job: "fire", E: E, slot: i }); a.state = "ride"; E.men.push(a); } E.col = micro.addBoxCollider(x, 1.2, z, 2.2, 2.4, 6.2, {});
    }
    // where a man stands or hangs on her
    function seat(E, i, out) { const S0 = [[-1.28, 0.62, -1.2], [1.28, 0.62, -1.2], [0, 0.7, -3.25]][i], s = Math.sin(E.yaw), c = Math.cos(E.yaw); return out.set(E.x + S0[0] * c + s * S0[2], S0[1], E.z - S0[0] * s + c * S0[2]); }
    function stepEngine(dt) {
      const E = F.fire; if (!E) return; E.t += dt; const men = E.men.filter(function (a) { return !a.dead && !a.air; }); for (const a of E.men) { a.t += dt; a.say = Math.max(0, a.say - dt); if (a.air && !a._ragActive) a.air = false; }
      const pick = function () { let b = null, bs = 0; for (const f of C.fires) { if (f.oil && f.size > 1.6) continue; const d = Math.hypot(f.x - E.x, f.z - E.z), s = f.size / (1 + d / 160) * (f.lot ? 1.4 : 1); if (G.inTown(f.x, f.z) && s > bs) { bs = s; b = f; } } return b; };
      if (E.state === "wait" || E.state === "drive") {
        if (!E.target || C.fires.indexOf(E.target) < 0) { E.target = F.alarm && men.length ? pick() : null; if (E.target) { const f = E.target; E.path = G.routeTo({ x: E.x, z: E.z }, { x: f.x, z: f.z }); E.path.pop(); E.state = "drive"; if (men[0]) speak(men[0], "Hold on!"); } else E.state = "wait"; }
        if (E.state === "drive") {
          const f = E.target, w = E.path[0], end = !w || Math.hypot(f.x - E.x, f.z - E.z) < 23; let block = false; if (!end) { const d = Math.hypot(w.x - E.x, w.z - E.z), ux = (w.x - E.x) / (d || 1), uz = (w.z - E.z) / (d || 1); if (d < 3) E.path.shift(); else { for (const k of [5, 8]) { const c = C.blocked(E.x + ux * k, E.z + uz * k); if (c) block = true; } const h = Math.atan2(ux, uz), e = wrap(h - E.yaw); E.yaw += clamp(e, -dt * 1.5, dt * 1.5); const vm = block ? 0 : Math.min(11, 3 + d * 0.5) * clamp(1.3 - Math.abs(e), 0.12, 1); E.v += clamp(vm - E.v, -dt * 9, dt * 4); E.x += Math.sin(E.yaw) * E.v * dt; E.z += Math.cos(E.yaw) * E.v * dt; if ((E.bell = (E.bell || 0) - dt) <= 0) { E.bell = 0.55; S.bell(Math.hypot(cam.position.x - E.x, cam.position.z - E.z)); } } }
          if (end || (block && E.v < 0.3)) { E.v = 0; E.state = "run"; E.t = 0; if (block && men[0]) speak(men[0], "Road's gone! Run it from here!"); E.men.forEach(function (a) { a.state = "off"; a.k = 0; }); }
        }
        if (E.v > 0 || E.cx !== E.x) { E.cx = E.x; micro.removeCollider(E.col); E.col = micro.addBoxCollider(E.x, 1.2, E.z, 2.2, 2.4, 6.2, { yaw: E.yaw }); } E.men.forEach(function (a, i) { if (a.dead || a.air) return; seat(E, a.slot, a.pos); a.pos.y += G.groundAt(E.x, E.z); a.yaw = E.yaw; a.sp = 0; if (pose(a, dt)) { const s = Math.sin(E.yaw), c = Math.cos(E.yaw), sx = a.slot === 2 ? -0.4 : (a.slot ? 0.86 : -0.86); for (const q of [["l", 0.3], ["r", -0.2]]) { const lz = a.slot === 2 ? -3.05 : -1.2 + q[1], lx = a.slot === 2 ? (q[0] === "l" ? 0.3 : -0.3) : sx; hand(a, q[0], E.x + lx * c + s * lz, a.pos.y + 1.35, E.z - lx * s + c * lz, 1); } } });
      } else {
        const f = E.target, alive = f && C.fires.indexOf(f) >= 0 && f.size > 0.12, A0 = men[0], A1 = men[1], A2 = men[2]; const sp = function (r, t) { const dx = E.x - f.x, dz = E.z - f.z, d = Math.hypot(dx, dz) || 1; return { x: f.x + dx / d * r - dz / d * t, z: f.z + dz / d * r + dx / d * t }; };
        if (E.state === "run") { if (!alive || !A0) { pack(E); } else { const st = E.stand || (E.stand = sp(Math.min(15, Math.max(9, Math.hypot(E.x - f.x, E.z - f.z) - 4)), 0)); if (A0.state === "off") { A0.state = "hose"; A0.path = [st]; A0.want = 4.6; } const there = walk(A0, dt) || D2(A0.pos, st.x, st.z) < 0.7; if (A1) { if (A1.state === "off") A1.state = "hose"; local(A0, 0.1, 0, -1.5, _w); heel(A1, _w.x, _w.z, 4.4); walk(A1, dt); } if (A2) { const s = Math.sin(E.yaw), c = Math.cos(E.yaw); A2.path = D2(A2.pos, E.x + 1.75 * c - s * 1.6, E.z - 1.75 * s - c * 1.6) > 0.5 ? [{ x: E.x + 1.75 * c - s * 1.6, z: E.z - 1.75 * s - c * 1.6 }] : null; A2.want = 2.4; if (!A2.path) A2.yaw = E.yaw - Math.PI / 2; walk(A2, dt); } if (there) { E.state = "spray"; E.wt = 0; if (A0) speak(A0, "Water on!"); } } }
        if (E.state === "spray") {
          E.wt += dt; if (!A0) { pack(E); return; } A0.sp = 0; A0.yaw += clamp(wrap(Math.atan2(f ? f.x - A0.pos.x : 0, f ? f.z - A0.pos.z : 1) - A0.yaw), -dt * 2, dt * 2); if (A1) { local(A0, 0.12, 0, -0.95, _w); if (D2(A1.pos, _w.x, _w.z) > 0.4) heel(A1, _w.x, _w.z, 1.5); else A1.path = null; walk(A1, dt); A1.yaw = A0.yaw; }
          const has = C.water(); E.water += ((has && E.wt > 1.4 ? 1 : 0) - E.water) * Math.min(1, dt * 1.3);
          if (!has && E.wt > 1.6) { if (!E.dry) { E.dry = true; speak(A0, "Nothing! The main's dry!"); } if (E.wt < 3) fx.bit(E.noz.position.x, E.noz.position.y, E.noz.position.z, Math.sin(A0.yaw) * 2, 0.4, Math.cos(A0.yaw) * 2, { life: 0.8, s0: 0.1, s1: 0.4, color: 0xaebac2, a: 0.4, drag: 0.4, fall: 12 }); if (E.wt > 5) { E.noWater = true; pack(E); return; } }
          if (E.water > 0.4 && alive) { jet(E, A0, f, dt); C.hose(f, dt * E.water); } if (!alive) { if (!E.done) { E.done = 1; speak(A0, "That's got it."); } E.doneT = (E.doneT || 0) + dt; if (E.doneT > 2.2) pack(E); }
        }
        if (E.state === "pack") { let all = true; for (const a of men) { seat(E, a.slot, _w); a.path = a.path || [{ x: _w.x + Math.cos(E.yaw) * (a.slot ? 0.5 : -0.5), z: _w.z }]; a.want = 3.2; if (!walk(a, dt)) all = false; else a.path = []; } if (all || E.t > 9) { E.state = "wait"; E.target = null; E.stand = null; E.men.forEach(function (a) { a.path = null; a.state = "ride"; }); } }
        // where there is no water there are still people: they go to whoever is under the bricks
        for (const a of men) { const hold = (a === A0 || a === A1) && (E.state === "run" || E.state === "spray"); const ok = pose(a, dt); if (hold && a === A0) { const br = E.water * 0.2, k = Math.sin(a.t * 21) * 0.012 * E.water; if (ok) { a.char.body.rotation.x += 0.16 + br * 0.5; a.group.updateMatrixWorld(true); } local(a, -0.22, 1.02 + k, 0.42, _w); E.noz.position.copy(_w); E.noz.rotation.set(-0.32 - 0.12 * E.water, a.yaw, 0, "YXZ"); E.noz.visible = true; if (ok) { hand(a, "l", _w.x + Math.sin(a.yaw) * 0.22, _w.y + 0.06, _w.z + Math.cos(a.yaw) * 0.22, 1); hand(a, "r", _w.x - Math.sin(a.yaw) * 0.12, _w.y - 0.04, _w.z - Math.cos(a.yaw) * 0.12, 1); } } else if (hold && ok) { local(a, -0.2, 0.9, 0.36, _w); hand(a, "l", _w.x, _w.y, _w.z, 1); local(a, -0.2, 0.86, 0.14, _w); hand(a, "r", _w.x, _w.y, _w.z, 1); } else if (a === A2 && ok && E.state === "spray") { const s = Math.sin(E.yaw), c = Math.cos(E.yaw), q = clamp(E.wt, 0, 1.2) * 3; hand(a, "r", E.x + 1.32 * c - s * (1.6 + Math.sin(q) * 0.12), 1.35 + Math.cos(q) * 0.12, E.z - 1.32 * s - c * (1.6 + Math.sin(q) * 0.12), 1); } }
      }
      E.root.position.set(E.x, G.groundAt(E.x, E.z), E.z); E.root.rotation.y = E.yaw; drawHose(E); S.hose(E.water > 0.3 ? clamp(1 - Math.hypot(cam.position.x - E.noz.position.x, cam.position.z - E.noz.position.z) / 45, 0, 1) : 0);
    }
    function pack(E) { E.state = "pack"; E.t = 0; E.water = 0; E.noz.visible = false; E.done = 0; E.doneT = 0; E.dry = false; for (const a of E.men) a.path = null; }
    // the stream: thrown from the branch to where the fire is, falling as it goes
    function jet(E, a, f, dt) { const p = E.noz.position, dx = f.x - p.x, dz = f.z - p.z, d = Math.hypot(dx, dz) || 1, T = 0.95, ty = Math.min(f.y, 16), vy = (ty - p.y) / T + 0.5 * 17 * T, n = PHONE ? 1 : 2; for (let i = 0; i < n; i++) if (rnd() < dt * 60) fx.bit(p.x + Math.sin(a.yaw) * 0.5, p.y + 0.12, p.z + Math.cos(a.yaw) * 0.5, dx / T + (rnd() - 0.5) * 1.1, vy + (rnd() - 0.5) * 0.9, dz / T + (rnd() - 0.5) * 1.1, { life: T * 1.15, s0: 0.13, s1: 0.8, color: 0xb9c8d4, color2: 0x9fb0bd, a: 0.62, drag: 0.06, fall: 17 / 0.06 }); }
    function drawHose(E) {
      if (!(E.noz.visible) || (E.state !== "run" && E.state !== "spray")) { hoseIM.count = 0; return; } const s = Math.sin(E.yaw), c = Math.cos(E.yaw), ax = E.x + 1.3 * c - s * 1.6, az = E.z - 1.3 * s - c * 1.6, b = E.noz.position; let px = ax, py = 1.2, pz = az; const L = Math.hypot(b.x - ax, b.z - az), nx = -(b.z - az) / (L || 1), nz = (b.x - ax) / (L || 1);
      for (let i = 1; i <= HN; i++) { const t = i / HN, sag = Math.sin(t * Math.PI), w = Math.sin(t * 9) * 0.9 * sag * (1 - E.water * 0.45), gx = ax + (b.x - ax) * t + nx * w, gz = az + (b.z - az) * t + nz * w, gy = G.groundAt(gx, gz) + 0.06, e = Math.max(Math.pow(Math.max(0, 1 - t * 9), 2) * 1.15, Math.pow(Math.max(0, (t - 0.88) / 0.12), 2) * (b.y - gy)); const y = gy + e; _v.set(gx - px, y - py, gz - pz); const l = _v.length() || 0.01; _v.multiplyScalar(1 / l); _q.setFromUnitVectors(_w.set(0, 0, 1), _v); const fat = 0.75 + E.water * 0.45; _m.compose(_w.set((gx + px) / 2, (y + py) / 2, (gz + pz) / 2), _q, _s.set(fat, fat, l * 1.04)); hoseIM.setMatrixAt(i - 1, _m); px = gx; py = y; pz = gz; } hoseIM.count = HN; hoseIM.instanceMatrix.needsUpdate = true;
    }

    // ============================================================ THE NIGHT
    F.spawn = function () {
      shelters(); civs(); for (const g of C.guns) if (g.ok) gunCrew(g); warden(); engine(); cellar(); airmen();
      // the ropes round the ones that have not gone off
      for (const d of C.duds) if (d.live) { const L = []; for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, b = (i + 1) / 5 * Math.PI * 2, r = 4.2; L.push(K.cyl(0.03, 0.03, 1.0, Math.cos(a) * r, 0.5, Math.sin(a) * r, 0xb8b0a0, null, 6)); const mx = (Math.cos(a) + Math.cos(b)) * r / 2, mz = (Math.sin(a) + Math.sin(b)) * r / 2, l = 2 * r * Math.sin(Math.PI / 5); L.push(K.box(0.02, 0.02, l, mx, 0.86, mz, 0xd8d0bc, 0, -(a + b) / 2, 0), K.box(0.03, 0.2, 0.28, mx, 0.74, mz, 0xa3201a, 0, -(a + b) / 2, 0)); } d.rope = mesh(K.merge(L), null, d.x, G.groundAt(d.x, d.z), d.z); }
      // somebody was missed this morning
      const r = C.roster.find(function (p) { return p.state === "hurt" && C.isDown(p.home) && !F.civs.some(function (a) { return a.rec === p; }); }); if (r) { const a = person("civilian", { variant: 88, build: r.f ? "f" : "m" }, 0, 0, { rec: r, f: r.f, temper: "steady" }); if (a) { F.civs.push(a); trap(a, r.home); } }
    };
    C.on(function (x, y, z, W, by, h) {
      if (!G.ground || (h && h.sea)) return; lastBang.x = x; lastBang.z = z; lastBang.t = F.t;
      for (const d of C.duds) if (d.live && d.fuse < 0 && Math.hypot(d.x - x, d.z - z) < 28) d.fuse = 1.2 + rnd() * 2;
      if (F.under) { const d = Math.hypot(x - F.under.x, z - F.under.z), k = clamp(1.15 - d / 210, 0, 1) * (W ? 1 : 0.6); if (k > 0.05) { F.shakeCellar(k); micro.shake && micro.shake(0.55 * k); } }
      if (h && h.L) for (const a of F.civs) if (a.state === "indoors" && a.rec.home === h.L) { if (C.isDown(h.L)) trap(a, h.L); else if (h01("st" + a.ph + h.L.hits) < 0.7) { outOf(a, "They've hit us!"); a.hp = Math.min(a.hp, 62); if (h01("sh" + a.ph) < 0.45) { a.hp = 40; a.bleed = 0; a.path = null; a.state = "down"; a.char.seatRef = null; } } }
    });
    C.onFall(function (L) { if (!G.ground) return; for (const H of F.shelters) if (H.L === L) buryStair(H); for (const a of F.civs) if (!a.dead && !a.hidden && a.state !== "in" && a.state !== "trapped" && D2(a.pos, L.cx, L.cz) < Math.max(L.w, L.d) * 0.62) { if (h01("cr" + a.ph) < 0.6) trap(a, L); else F.hurt(a, 75, { x: L.cx, z: L.cz }); } });
    C.onGun(function (g) { if (G.ground) F.crewHurt(g); });
    F.step = function (dt) {
      F.t += dt; if (F.alarm) F.alarmT = (F.alarmT || 0) + dt;
      for (const a of F.civs) { if (a.dead) { lie(a, dt); continue; } stepCiv(a, dt); } for (const a of F.crews) { if (a.dead) { lie(a, dt); if (a.clip) a.clip.visible = false; if (a.tube) a.tube.visible = false; continue; } stepCrew(a, dt); }
      if (F.warden) { if (F.warden.dead) lie(F.warden, dt); else stepWarden(F.warden, dt); } stepEngine(dt); for (const a of F.fire ? F.fire.men : []) if (a.dead) lie(a, dt); stepCellar(dt); stepStairs(dt);
      for (const d of C.duds) { if (!d.live) { if (d.rope) d.rope.visible = false; continue; } if (d.fuse > 0) { d.tick -= dt; if (d.tick <= 0) { d.tick = 0.25; S.tick1(eye(d)); } if ((d.fuse -= dt) <= 0) { d.fuse = 0; C.boomDud(d); } } }
    };
    // (too far off for the solver: he still goes down like a man and not like a gate)
    function lie(a, dt) { if (a.fallT == null || a.fallT > 1) return; a.fallT += dt / 0.7; const k = Math.min(1, a.fallT * a.fallT); a.group.rotation.set(-k * Math.PI / 2, a.yaw, 0, "YXZ"); a.group.position.y = G.groundAt(a.pos.x, a.pos.z) + 0.12 * k; try { CBZ.animChar(a.char, 0, dt); } catch (e) {} }
    F.allOut = function () { F.clear = true; F.alarm = false; for (const a of F.trapped) if (a.air0 > 60 && a.dig < 0.6) { a.dead = true; a.fallT = 2; a.group.visible = false; if (a.rec) a.rec.state = "dead"; } F.trapped = F.trapped.filter(function (a) { return !a.dead; }); for (const H of F.shelters) { if (H.shut) { H.shut = false; H.dig = 1; H.heap.visible = false; } H.inside.forEach(function (a, i) { if (a.lying) return; a.upd = false; a.char.kneelB = 0; a.hidden = false; a.group.visible = true; a.char.sitting = false; a.char.seatRef = null; const s = Math.sin(H.yaw), c = Math.cos(H.yaw), r = 2.4 + (i % 4) * 1.3, o = ((i * 7) % 5 - 2) * 1.1; a.pos.set(H.x + s * r + c * o, 0, H.z + c * r - s * o); a.pos.y = G.groundAt(a.pos.x, a.pos.z); a.group.rotation.set(0, H.yaw, 0); a.yaw = H.yaw; a.state = "out"; const L = a.rec && a.rec.home; if (a.foe && F.warden) go(a, F.warden.siren.x + 2.2, F.warden.siren.z + 1.4, 1.2); else if (L && L.door) go(a, L.door.x + L.door.nx * 4, L.door.z + L.door.nz * 4, 1.2); }); H.inside = H.inside.filter(function (a) { return a.lying; }); } for (const a of F.civs) if (!a.dead && (a.state === "cower" || a.state === "frozen" || a.state === "run")) { a.char.pose = null; a.state = "out"; } };
    F.actors = function (out) { if (!G.ground) return out; for (const a of F.all) if (!a.dead && !a.hidden) out.push(a); return out; };
    return F;
  };
})();
