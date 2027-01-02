/* ============================================================
   city/mourning.js: FLOWERS AT THE GATE. (Gang City, Frontier)

   Whoever stood for a country has been shot, and for three days people come to where he lived. Along the fence lies a bank
   of flowers two metres deep, some stand against the wall, there are candles that burn at night and a framed picture of
   him; every morning there is more of it. By day a handful of people stand before it with their heads bowed, one of them
   on his knee, and say something about him. Whoever was seen doing it is known to them.

   One gate at a time, the one he is near. Whoever died, and where, is told by the file that knows it:
     CBZ.mourning.add(fn)   fn() -> [{ key, day (when it was), x, z, ry (out of the gate is +z, along it is x), beds: [[x0, x1, z0, z1], ...]
                                       (z0 is the wall; the picture stands in the first), places: [[x, z, kneels], ...], who: [name, gender],
                                       face: [skin, hair, bald] | null, you, seen, lines(): [what they say] }]
     CBZ.mourning.face(ped) his colours, for `face`
     CBZ.mourning.state()   { key, flowers, people }
   Used by src/frontier/ruler_dead.js (the rulers) and city/pres_dead.js (the President)
   Cost: one look a second at the lists. Near one, one draw of some ten thousand triangles, at night a second one for the flames.
   LOAD: after city/firstpeople.js (its people), errand.js, entities/poses.js
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, K = CBZ && CBZ.cityFirstKit;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game || !K || CBZ.mourning) return;
  const g = CBZ.game, DAYS = 3, OPEN = [8.5, 19], NEAR = 240, hash = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; };
  const SRC = [], WHO = [["f", 61, "blouse"], ["m", 44, "denim_jacket"], ["f", 33, "blouse"], ["m", 70, "puffer"], ["f", 52, "blouse"], ["m", 58, "suit"]];
  let N = null;                                                           // { q: where and who, L: the people, mesh, fire, n, t, k, day: they came on, knew, talk }
  const me = function () { return CBZ.player.pos; }, far = function (q) { return Math.hypot(q.x - me().x, q.z - me().z); };
  const at = function (q, x, z) { const c = Math.cos(q.ry), s = Math.sin(q.ry), p = { x: q.x + x * c + z * s, z: q.z - x * s + z * c }; p.y = K.floor(p.x, p.z); return p; };
  const mourns = function (q) { return !!q && K.day() - q.day < DAYS; };

  /* ---- WHAT LIES THERE, all of it one mesh: painted triangles */
  const HEADS = [0xc3222b, 0xf0b81e, 0x3557b8, 0xf4f1ea, 0xd9638f, 0xc3222b, 0x6f3fa0, 0xe2701c], PAPER = [0xe8dfca, 0xb98f5e, 0x2e5a3c, 0xc9d7e6, 0xe8b8c4, 0xf2efe6], LEAF = [0x24512b, 0x1c4326, 0x2f6334], JAR = [0xa01c20, 0xe9e3d4, 0xa01c20, 0x2d4a9a];
  function sheet(T) {
    const pos = [], nor = [], col = [], a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), u = new T.Vector3(), v = new T.Vector3(), ink = {}, hue = function (h) { return ink[h] || (ink[h] = new T.Color(h)); };
    const S = { M: new T.Matrix4(), n: 0,
      tri: function (p, q, r, h, k) { a.fromArray(p).applyMatrix4(S.M); b.fromArray(q).applyMatrix4(S.M); c.fromArray(r).applyMatrix4(S.M); u.subVectors(b, a); v.subVectors(c, a); u.cross(v).normalize(); const m = hue(h), e = k == null ? 1 : k; for (const w of [a, b, c]) { pos.push(w.x, w.y, w.z); nor.push(u.x, u.y, u.z); col.push(m.r * e, m.g * e, m.b * e); } S.n++; },
      glow: function (i, r, g1, b1) { const o = col.length - 9 + i * 3; col[o] = r; col[o + 1] = g1; col[o + 2] = b1; },
      quad: function (p, q, r, t, h, k) { S.tri(p, q, r, h, k); S.tri(p, r, t, h, k); },
      box: function (x, y, z, w, H, d, h) { const X = [x - w / 2, x + w / 2], Y = [y - H / 2, y + H / 2], Z = [z - d / 2, z + d / 2], P = function (i, j, k) { return [X[i], Y[j], Z[k]]; };
        S.quad(P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1), h); S.quad(P(1, 0, 0), P(0, 0, 0), P(0, 1, 0), P(1, 1, 0), h); S.quad(P(1, 0, 1), P(1, 0, 0), P(1, 1, 0), P(1, 1, 1), h); S.quad(P(0, 0, 0), P(0, 0, 1), P(0, 1, 1), P(0, 1, 0), h); S.quad(P(0, 1, 1), P(1, 1, 1), P(1, 1, 0), P(0, 1, 0), h); },
      disc: function (x, y, z, rx, ry, h, n, a0, a1) { const N = n || 14, A0 = a0 || 0, A1 = a1 == null ? Math.PI * 2 : a1; for (let i = 0; i < N; i++) { const p = A0 + (A1 - A0) * i / N, q = A0 + (A1 - A0) * (i + 1) / N; S.tri([x, y, z], [x + Math.cos(p) * rx, y + Math.sin(p) * ry, z], [x + Math.cos(q) * rx, y + Math.sin(q) * ry, z], h); } },
      mesh: function (m, name) { const G = new T.BufferGeometry(); G.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); G.setAttribute("normal", new T.Float32BufferAttribute(nor, 3)); G.setAttribute("color", new T.Float32BufferAttribute(col, 3)); G.computeBoundingSphere(); const o = new T.Mesh(G, m); o.name = name; o.userData.noBatch = true; return o; } };
    return S;
  }
  // paper round the stems, leaves out of it, eleven heads that stand over the rim: it lies along z, heads at the far end
  function bunch(S, s, k) {
    const r = function (n) { return hash(s + n * 0.37, k, 0x541); }, pap = PAPER[Math.floor(r(1) * PAPER.length)], one = HEADS[Math.floor(r(2) * HEADS.length)], two = r(3) < 0.45 ? one : HEADS[Math.floor(r(4) * HEADS.length)], leaf = LEAF[Math.floor(r(5) * 3)], N = 7, R = 0.15, y = 0.15;
    for (let i = 0; i < N; i++) { const p = i / N * 6.283, q = (i + 1) / N * 6.283, e = 0.74 + 0.26 * (i % 2); S.tri([0, 0.06, -0.32], [Math.cos(p) * R, y + Math.sin(p) * R * 0.86, 0.09 + 0.05 * (i % 2)], [Math.cos(q) * R, y + Math.sin(q) * R * 0.86, 0.09 + 0.05 * ((i + 1) % 2)], pap, e); }
    S.quad([-0.035, 0.07, -0.29], [0.035, 0.05, -0.29], [0.06, 0.03, -0.47], [-0.06, 0.05, -0.47], leaf); S.quad([0, 0.09, -0.29], [0.01, 0.03, -0.29], [0.03, 0.02, -0.45], [-0.02, 0.1, -0.45], leaf, 0.8); S.quad([-0.07, 0.12, -0.17], [0.07, 0.12, -0.17], [0.09, 0.115, -0.1], [-0.09, 0.115, -0.1], one, 0.9);
    for (let i = 0; i < 7; i++) { const p = (i + r(i + 9) * 0.6) / 7 * 6.283, c = Math.cos(p), d = Math.sin(p), w = 0.05; S.tri([c * 0.1 - d * w, y + d * 0.1 + c * w, 0.15], [c * 0.1 + d * w, y + d * 0.1 - c * w, 0.15], [c * 0.24, y + 0.02 + d * 0.21, 0.27 + r(i + 17) * 0.07], leaf, 0.7 + 0.3 * r(i + 23)); }
    for (let i = 0; i < 11; i++) {
      const p = i * 2.4 + r(6) * 6, m = i ? 0.07 + 0.012 * i + 0.03 * r(i + 30) : 0, x = Math.cos(p) * m, e = Math.sin(p) * m * 0.9, z = 0.3 - m * 0.75 + 0.03 * r(i + 40), L = Math.hypot(x * 2.2, e * 2.2 + 0.06, 0.24), nx = x * 2.2 / L, ny = (e * 2.2 + 0.06) / L, nz = 0.24 / L, h = i % 3 === 1 ? two : one, q = 0.069 + 0.013 * r(i + 50), t = 0.055;
      // (a cup: five petals to a tip that looks out of the bunch)
      const ax = Math.abs(ny) < 0.9 ? [nz, 0, -nx] : [1, 0, 0], al = Math.hypot(ax[0], ax[1], ax[2]) || 1, ux = ax[0] / al, uz = ax[2] / al, vx = ny * uz, vy = nz * ux - nx * uz, vz = -ny * ux, at = function (g) { const C = Math.cos(g) * q, D = Math.sin(g) * q; return [x + ux * C + vx * D, y + e + vy * D, z + uz * C + vz * D]; };
      for (let j = 0; j < 5; j++) S.tri([x + nx * t, y + e + ny * t, z + nz * t], at(j * 1.2566), at((j + 1) * 1.2566), h, 0.7 + 0.1 * j);
    }
  }
  // him, behind glass, a black ribbon over the corner, on three legs
  function picture(S, q) {
    const f = q.who[1] === "f", F = q.face || [[0xe2b592, 0xc68c62, 0x8a5a3c, 0xf0c9a8][Math.floor(hash(q.who[0].length, 3, 0x551) * 4)], [0x3a2a1e, 0x8a8a88, 0x1d1a18][Math.floor(hash(q.who[0].length, 5, 0x552) * 3)], 0], skin = F[0], hair = F[1], wood = 0x3a2a1c, gilt = 0xa8843f, y = 1.12, Z = 0.075, cloth = f ? 0x5a2736 : 0x20242c;
    for (const e of [-1, 1]) S.quad([e * 0.36 - 0.025, 0, 0.08], [e * 0.36 + 0.025, 0, 0.08], [e * 0.08 + 0.025, 1.62, -0.06], [e * 0.08 - 0.025, 1.62, -0.06], wood); S.quad([-0.025, 0, -0.5], [0.025, 0, -0.5], [0.025, 1.55, -0.07], [-0.025, 1.55, -0.07], wood); S.box(0, y - 0.42, 0.07, 0.7, 0.05, 0.1, wood);
    S.box(0, y, 0.055, 0.62, 0.8, 0.03, gilt); S.quad([-0.265, y - 0.355, Z], [0.265, y - 0.355, Z], [0.265, y + 0.355, Z], [-0.265, y + 0.355, Z], 0x71859a);
    if (f && !F[2]) S.disc(0, y + 0.03, Z + 0.002, 0.155, 0.21, hair);                                        // (hers falls to the shoulders)
    S.quad([-0.24, y - 0.355, Z + 0.004], [0.24, y - 0.355, Z + 0.004], [0.15, y - 0.17, Z + 0.004], [-0.15, y - 0.17, Z + 0.004], cloth); S.tri([-0.075, y - 0.165, Z + 0.006], [0, y - 0.33, Z + 0.006], [0.075, y - 0.165, Z + 0.006], 0xf0ede6); if (!f) S.quad([-0.02, y - 0.18, Z + 0.008], [0, y - 0.32, Z + 0.008], [0, y - 0.32, Z + 0.008], [0.02, y - 0.18, Z + 0.008], 0x9c2028);
    S.quad([-0.045, y - 0.19, Z + 0.007], [0.045, y - 0.19, Z + 0.007], [0.045, y - 0.08, Z + 0.007], [-0.045, y - 0.08, Z + 0.007], skin, 0.86); for (const e of [-1, 1]) S.disc(e * 0.112, y + 0.04, Z + 0.008, 0.018, 0.032, skin, 8);
    S.disc(0, y + 0.045, Z + 0.01, 0.112, 0.15, skin, 18); if (!F[2]) { S.disc(0, y + 0.085, Z + 0.012, 0.12, 0.125, hair, 14, 0.12, Math.PI - 0.12); S.disc(0, y + 0.082, Z + 0.013, 0.09, f ? 0.05 : 0.036, skin, 12, 0, Math.PI); }
    for (const e of [-1, 1]) { S.disc(e * 0.042, y + 0.045, Z + 0.015, 0.012, 0.009, 0x1c1a19, 8); S.quad([e * 0.042 - 0.02, y + 0.066, Z + 0.015], [e * 0.042 + 0.02, y + 0.066, Z + 0.015], [e * 0.042 + 0.02, y + 0.073, Z + 0.015], [e * 0.042 - 0.02, y + 0.073, Z + 0.015], hair, 0.8); }
    S.tri([-0.011, y + 0.004, Z + 0.015], [0.011, y + 0.004, Z + 0.015], [0, y + 0.04, Z + 0.015], skin, 0.78); S.quad([-0.032, y - 0.04, Z + 0.015], [0.032, y - 0.04, Z + 0.015], [0.026, y - 0.03, Z + 0.015], [-0.026, y - 0.03, Z + 0.015], 0x8a4038);
    S.quad([0.14, y - 0.41, Z + 0.02], [0.2, y - 0.41, Z + 0.02], [0.32, y - 0.25, Z + 0.02], [0.32, y - 0.17, Z + 0.02], 0x0d0d0f);
  }
  const hid = function (q) { return !CBZ.unseen || CBZ.unseen({ x: q.x, y: K.floor(q.x, q.z), z: q.z, r: 4, h: 1.7 }); };
  let PAINT = null, FIRE = null;
  // out of the scene, and off the card
  function sweep() { if (!N || !N.mesh) return; for (const m of [N.mesh, N.fire]) if (m) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); } N.mesh = N.fire = null; }
  function lay(on) {
    sweep(); const A = CBZ.city && CBZ.city.arena, T = window.THREE, q = N.q; if (!on || !A || !A.root || !T) return;
    if (!PAINT) { PAINT = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }); FIRE = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, transparent: true, depthWrite: false, blending: T.AdditiveBlending }); }
    const S = sheet(T), L = sheet(T), y0 = K.floor(q.x, q.z), full = 0.62 + 0.19 * Math.min(2, Math.max(0, K.day() - q.day)), E = new T.Euler(), Q = new T.Quaternion(), V = new T.Vector3(), one = new T.Vector3(1, 1, 1);
    const place = function (O, x, y, z, rx, ry, k) { const p = at(q, x, z); E.set(rx, ry, 0, "YXZ"); O.M.compose(V.set(x, p.y - y0 + y, z), Q.setFromEuler(E), k ? one.clone().multiplyScalar(k) : one); }; let n = 0;
    q.beds.forEach(function (b, j) {
      const W = b[1] - b[0], D = b[3] - b[2], nx = Math.max(2, Math.round(W / 0.38)), nz = Math.max(2, Math.round(D / 0.38)), easel = j ? 1e9 : (b[0] + b[1]) / 2;
      for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
        const s = i + j * 41, h = function (t) { return hash(s, k + t * 11, 0x561 + t); }; if (h(1) > full) continue; const x = b[0] + (i + 0.5 + (h(2) - 0.5) * 0.7) * W / nx, z = b[2] + (k + 0.5 + (h(3) - 0.5) * 0.6) * D / nz; if (Math.abs(x - easel) < 0.42 && z > b[3] - 0.75) continue;
        // the row at the wall stands; the others lie as they were put down, heads out most of them, each on the ones behind it; and what fell off lies under them
        if (!k) place(S, x, 0.42, b[2] + 0.3, -1.22 - h(4) * 0.16, Math.PI + (h(5) - 0.5) * 0.7, 1.04); else { const back = h(8) < 0.24, t = (1 - k / nz) * 0.34 + 0.12 + 0.16 * h(6); place(S, x, 0.01 + (1 - k / nz) * 0.12 * h(4) + (back ? 0 : 0.4 * Math.sin(t)), z, back ? -0.08 : -t, (back ? Math.PI : 0) + (h(5) - 0.5) * 1.7, 0.94 + 0.2 * h(7)); } bunch(S, s, k); n++;
        place(S, x, 0.012, z, 0, h(9) * 6); S.tri([-0.24, 0, -0.16], [0.26, 0, -0.08], [0.02, 0, 0.27], LEAF[(i + k) % 3]);
      }
      // candles in jars, most of them along the edge; and cards among the flowers
      for (let i = 0; i < Math.round(W * 2.1); i++) {
        const h = function (t) { return hash(i + j * 41, t, 0x571); }, x = b[0] + (i + 0.2 + h(1) * 0.6) * W / Math.round(W * 2.1), z = h(2) < 0.75 ? b[3] + 0.08 + h(3) * 0.3 : b[2] + D * (0.35 + 0.5 * h(3)), t = 0.13 + h(4) * 0.1, up = z > b[3] ? 0 : 0.1, c = JAR[Math.floor(h(5) * 4)], P = function (k, y) { return [Math.cos(k * 1.0472) * 0.05, y, Math.sin(k * 1.0472) * 0.05]; };
        place(S, x, up, z, 0, 0); for (let k = 0; k < 6; k++) { S.quad(P(k, 0), P(k + 1, 0), P(k + 1, t), P(k, t), c, 0.8 + 0.2 * (k % 2)); S.tri([0, t - 0.02, 0], P(k + 1, t), P(k, t), 0xf0e6cc); }
        place(L, x, up, z, 0, h(6) * 3); for (const e of [0, 1]) { const u = e ? 0 : 0.016, w = e ? 0.016 : 0; L.tri([-u, t, -w], [u, t, w], [0, t + 0.075, 0], 0xffd27a); }
        for (let k = 0; k < 8; k++) { const p = k * 0.7854, r = 0.6; L.tri([0, 0.025, 0], [Math.cos(p) * r, 0.025, Math.sin(p) * r], [Math.cos(p + 0.7854) * r, 0.025, Math.sin(p + 0.7854) * r], 0x000000); L.glow(0, 0.34, 0.17, 0.05); }
      }
      for (let i = 0; i < Math.round(W); i++) { const h = function (t) { return hash(i + j * 41, t, 0x581); }; place(S, b[0] + h(1) * W, 0.2, b[2] + D * (0.2 + 0.75 * h(2)), -0.7 - h(3) * 0.5, (h(4) - 0.5) * 1.2); S.quad([-0.09, 0, 0], [0.09, 0, 0], [0.09, 0.13, 0], [-0.09, 0.13, 0], 0xf6f3ea); S.quad([-0.06, 0.08, 0.002], [0.05, 0.08, 0.002], [0.05, 0.088, 0.002], [-0.06, 0.088, 0.002], 0x50545c); S.quad([-0.06, 0.05, 0.002], [0.03, 0.05, 0.002], [0.03, 0.058, 0.002], [-0.06, 0.058, 0.002], 0x50545c); }
      if (!j) { place(S, easel, 0, b[3] - 0.3, 0, 0); picture(S, q); }
    });
    const put = function (m) { m.position.set(q.x, y0, q.z); m.rotation.y = q.ry; m.updateMatrix(); A.root.add(m); return m; }; N.mesh = put(S.mesh(PAINT, "flowers at the gate")); N.mesh.receiveShadow = true; N.fire = put(L.mesh(FIRE, "candles at the gate")); N.n = n; burn(true);
  }
  // they are lit when it gets dark, and not one of them burns still
  function burn(now) { const m = N && N.fire; if (!m) return; const k = CBZ.nightAmount == null ? 0 : +CBZ.nightAmount || 0, on = k > 0.2; if (now || m.visible !== on) m.visible = on; if (on) { const f = Math.min(1, k * 1.6) * (0.84 + 0.16 * hash(Math.floor((CBZ.now || 0) / 250), 1, 0x591)); FIRE.color.setRGB(f, f, f); } }

  /* ---- THE PEOPLE. Heads down, hands folded, till somebody speaks */
  const damp = function (a, b, r, dt) { return a + (b - a) * (1 - Math.exp(-r * dt)); };
  if (CBZ.charPoses && !CBZ.charPoses.mourn) CBZ.charPoses.mourn = function (ch, dt) {
    const p = ch.parts || {}, J = ch.low || {}, r = 5, b = Math.sin((ch.breath || 0) * 0.9) * 0.012;
    if (p.la) { p.la.rotation.x = damp(p.la.rotation.x, -0.42 + b, r, dt); p.la.rotation.z = damp(p.la.rotation.z, 0.2, r, dt); } if (J.la) J.la.rotation.x = damp(J.la.rotation.x, -0.72, r, dt);
    if (p.ra) { p.ra.rotation.x = damp(p.ra.rotation.x, -0.46 + b, r, dt); p.ra.rotation.z = damp(p.ra.rotation.z, -0.2, r, dt); } if (J.ra) J.ra.rotation.x = damp(J.ra.rotation.x, -0.7, r, dt);
    if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x, 0.46, r, dt);
  };
  const posed = function (p, on) { const c = p.char; if (!c || !CBZ.setCharPose) return; if (on ? c.pose !== "mourn" : c.pose === "mourn") CBZ.setCharPose(c, on ? "mourn" : null); };
  const knee = function (p, on, q) { const M = CBZ.moves; if (!p._kneels || !M || !M.kneel || on === !!p._down) return; const r = K.safe(function () { return M.kneel(p, on ? { look: { x: q.x, z: q.z } } : false); }, false); p._down = on && !!r; };
  function mourn(p, speaks) {
    if (K.upset(p)) { knee(p, false); posed(p, false); return; } if (speaks && !p._kneels) { posed(p, false); K.stand(p, me()); return; } if (!p._down) K.stand(p, p._to); posed(p, true); knee(p, true, p._to);
  }
  // they stand there already when he comes near: never in his sight, and nobody the same day once they have gone
  function fill() {
    const q = N.q, P0 = q.places.map(function (p) { return at(q, p[0], p[1]); }); if (P0.some(function (p) { return !K.offstage(p) || far(p) < 14; })) return; N.day = K.day(); N.knew = false; N.t = 4; lay(true);
    N.L = P0.map(function (p, k) { const w = WHO[k % WHO.length], o = q.places[k], m = K.person(p, { k: "mourn" + k, seed: "mourn:" + q.key + ":" + q.day + ":" + k, gender: w[0], age: w[1], outfit: w[2], aggr: 0.1, wealth: 0.4 }); if (m) { m._part = "mourns"; m._to = at(q, o[0], o[1] - 4); m._kneels = !!o[2]; K.stand(m, m._to); } return m; }).filter(Boolean);
  }
  function gone(home) { const L = N.L; N.L = []; for (const p of L) { if (K.gone(p)) continue; knee(p, false); posed(p, false); if (home) { if (!K.upset(p)) K.off(p); } else if (CBZ.cityUnpostNpc) K.safe(function () { CBZ.cityUnpostNpc(p); }, 0); } }
  const said = function (q, L) { const f = q.who[1] === "f"; return f ? L.map(function (t) { return t.replace(/\bHe\b/g, "She").replace(/\bhe\b/g, "she").replace(/\bhim\b/g, "her").replace(/\bhis\b/g, "her"); }) : L; };
  const all = function () { let L = []; for (const f of SRC) L = L.concat(K.safe(f, []) || []); return L; };
  function step(d) {
    // (what is known of it changes: who was seen, who paid)
    if ((look -= d) <= 0) { look = 5; const n = all().filter(function (p) { return p.key === N.q.key; })[0]; if (n) N.q = n; }
    const q = N.q, D = far(q), h = K.hour(), open = h >= OPEN[0] && h < OPEN[1]; N.L = N.L.filter(function (p) { return !K.gone(p); });
    if (!mourns(q) || D > NEAR + 60) { gone(D <= NEAR + 60); if (!hid(q)) { burn(); return; } lay(false); N = null; return; } burn(); if (!open) { gone(true); return; }
    if (!N.L.length) { if (N.day !== K.day()) fill(); return; } if (N.talk && (N.talk.t -= d) <= 0) N.talk = null; for (const p of N.L) mourn(p, !!N.talk && N.talk.p === p); const A = N.L.filter(function (p) { return !K.upset(p); }), t = function (p) { return K.hyp(p.pos, me()); }; if (!A.length) return;
    if ((N.t -= d) > 0) return; A.sort(function (a, b) { return t(a) - t(b); }); if (t(A[0]) > 13 || CBZ.player.driving && t(A[0]) > 9) return;
    // (they have seen his picture)
    if (q.you && q.seen && !N.knew && t(A[0]) < 9) { N.knew = true; N.t = 1e6; for (const p of A) { knee(p, false); posed(p, false); } K.say(A[0], "That's him! That's the one who shot " + (q.who[1] === "f" ? "her" : "him") + "!", 3.4); if (CBZ.cityRaiseStars) K.safe(function () { CBZ.cityRaiseStars(2, "murder"); }, 0); A.forEach(function (p) { CBZ.cityErrand.free(p); }); return; }
    const L = said(q, q.lines()), w = A[Math.floor(hash(N.k = (N.k || 0) + 1, q.day, 0x534) * Math.min(3, A.length))]; if (t(w) < 13) { N.talk = { p: w, t: 4 }; mourn(w, true); K.say(w, L[N.k % L.length], 3.6); N.t = 9; } else N.t = 2;
  }
  let acc = 0, look = 0, WAS = null;
  CBZ.onUpdate(46.79, function (dt) {
    if (g.mode !== "city" || !CBZ.player || !CBZ.player.pos) return; const w = g.cityWorld || null; if (w !== WAS) { WAS = w; if (N) { gone(false); lay(false); N = null; } } if (g.state !== "playing" || !w || !CBZ.cityErrand || (acc += dt || 0) < 0.25) return; const d = acc; acc = 0;
    if (N) { step(d); return; } if ((look -= d) > 0) return; look = 1;
    // (never before his eyes)
    for (const q of all()) if (mourns(q) && far(q) < NEAR && hid(q)) { N = { q: q, L: [], mesh: null, t: 4, k: 0, day: -1, knew: false }; lay(true); const h = K.hour(); if (h >= OPEN[0] && h < OPEN[1]) fill(); return; }
  });
  const face = function (p) { const o = p && p.char && p.char.look; return o && typeof o.skin === "number" ? [o.skin, typeof o.hair === "number" ? o.hair : 0x3a2a1e, /bald|shaved/i.test(o.hairStyle || "") ? 1 : 0] : null; };
  CBZ.mourning = { DAYS: DAYS, face: face, add: function (f) { SRC.push(f); }, state: function () { return { key: N ? N.q.key : "", flowers: N && N.mesh ? N.n : 0, people: N ? N.L.length : 0 }; } };
})();
