/* ============================================================
   warlord/war/anc_walls.js : THE STONES OF A TOWN.

   anc_siege.js says where a wall, its gate, towers and stairs are (SI.plan);
   this builds what one sees of them, and the town behind: dressed stone in
   courses, battlements with a gap for every ladder, two leaves of plank and
   iron, steps down to the square, roofs along the streets.

     WAR.ancWalls.build(P, field) -> { step(dt, gate) }
   Called by anc_field.js while it builds its ground: everything here goes into
   field.root and field.own, and leaves with them. field.inst / .look / .rnd are
   the ground's own tools.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.warlord) return;
  const WAR = (CBZ.warlord.war = CBZ.warlord.war || {}), WL = (WAR.ancWalls = {});
  const PI = Math.PI, PHONE = CBZ.deviceClass === "phone";
  const cl = (v, a, b) => (v < a ? a : v > b ? b : v), ease = (k) => k * k * (3 - 2 * k);

  /* BLOCKS WITH THE STONE'S OWN MEASURE. Every face knows its metres, so the
     courses run on round a corner and no block is ever stretched. (x, y, b) as
     in the plan; b becomes z here, and the faces are wound to look outward
     whichever way the town lies. */
  const M = 3.2;                                       // metres the painted stone covers
  function Blocks(P) { this.P = P; this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  Blocks.prototype.quad = function (a, nx, ny, nb, k) {
    const P = this.P, nz = nb * P.dir, o = this.p.length / 3, v = a.map((q) => [q[0], q[1], P.zOf(q[2])]);
    for (const q of v) {
      this.p.push(q[0], q[1], q[2]); this.n.push(nx, ny, nz);
      this.u.push((nx ? q[2] : q[0]) / M, (ny ? q[2] : q[1]) / M);
      const low = ny ? 1 : 0.70 + 0.30 * cl((q[1] - P.y) / 1.5, 0, 1); this.c.push(k * low, k * low * 0.985, k * low * 0.96);          // dirt and shadow gather at the foot
    }
    const e = (i, j) => v[i].map((q, w) => q - v[j][w]), A = e(1, 0), B = e(2, 0), side = (A[1] * B[2] - A[2] * B[1]) * nx + (A[2] * B[0] - A[0] * B[2]) * ny + (A[0] * B[1] - A[1] * B[0]) * nz;
    if (side > 0) this.i.push(o, o + 1, o + 2, o, o + 2, o + 3); else this.i.push(o, o + 2, o + 1, o, o + 3, o + 2);
  };
  // a block. skip: the faces nobody can see, as letters (f outside, b town side, l r t d)
  Blocks.prototype.box = function (x0, x1, y0, y1, b0, b1, k, skip) {
    const s = skip || "d", K = k || 1;
    if (s.indexOf("f") < 0) this.quad([[x0, y0, b0], [x1, y0, b0], [x1, y1, b0], [x0, y1, b0]], 0, 0, -1, K);
    if (s.indexOf("b") < 0) this.quad([[x0, y0, b1], [x1, y0, b1], [x1, y1, b1], [x0, y1, b1]], 0, 0, 1, K);
    if (s.indexOf("l") < 0) this.quad([[x0, y0, b0], [x0, y0, b1], [x0, y1, b1], [x0, y1, b0]], -1, 0, 0, K);
    if (s.indexOf("r") < 0) this.quad([[x1, y0, b0], [x1, y0, b1], [x1, y1, b1], [x1, y1, b0]], 1, 0, 0, K);
    if (s.indexOf("t") < 0) this.quad([[x0, y1, b0], [x1, y1, b0], [x1, y1, b1], [x0, y1, b1]], 0, 1, 0, K * 1.05);
    if (s.indexOf("d") < 0) this.quad([[x0, y0, b0], [x1, y0, b0], [x1, y0, b1], [x0, y0, b1]], 0, -1, 0, K * 0.6);
    return this;
  };
  Blocks.prototype.done = function () {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g;
  };

  // eight courses, no two blocks cut alike, the joints a finger deep
  function stoneTexture(rnd) {
    const N = 512, c = document.createElement("canvas"); c.width = c.height = N; const q = c.getContext("2d"), H = N / 8; q.fillStyle = "#6f6350"; q.fillRect(0, 0, N, N);
    for (let r = 0; r < 8; r++) {
      const cuts = [0]; let x = 0; while (x < N - 150) { x += 76 + rnd() * 74; cuts.push(x); } cuts.push(N); const off = (r % 2) * 41 + rnd() * 20;
      for (let i = 0; i < cuts.length - 1; i++) {
        const v = 172 + rnd() * 40, w = cuts[i + 1] - cuts[i] - 4, warm = rnd() * 10; for (const d of [0, -N]) {
          const X = cuts[i] + off + d + 2, Y = r * H + 2, hh = H - 4; q.fillStyle = "rgb(" + (v | 0) + "," + ((v * 0.93 - warm * 0.3) | 0) + "," + ((v * 0.80 - warm) | 0) + ")"; q.fillRect(X, Y, w, hh);
          q.fillStyle = "rgba(255,248,225,.20)"; q.fillRect(X, Y, w, 3); q.fillRect(X, Y, 3, hh); q.fillStyle = "rgba(40,30,18,.24)"; q.fillRect(X, Y + hh - 4, w, 4); q.fillRect(X + w - 3, Y, 3, hh);
        }
      }
    }
    for (let i = 0; i < 2200; i++) { q.fillStyle = rnd() < 0.55 ? "rgba(60,46,28,.16)" : "rgba(255,250,232,.16)"; const s = 1 + rnd() * 3.4; q.fillRect(rnd() * N, rnd() * N, s, s * (0.5 + rnd())); }
    for (let i = 0; i < 16; i++) { const x = rnd() * N, y = rnd() * N, h = 40 + rnd() * 130, g = q.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, "rgba(48,38,26,.20)"); g.addColorStop(1, "rgba(48,38,26,0)"); q.fillStyle = g; q.fillRect(x, y, 5 + rnd() * 16, h); }          // where the rain has run
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
  }

  function masonry(P, F) {
    const B = new Blocks(P), y0 = P.y - 1.6, T = P.top, h = P.half, L = P.len, lip = -h + 0.36;
    // the curtain, cut at the gate; the walk goes on over it
    const run = function (x0, x1) { for (let x = x0; x < x1 - 0.01; x += 24) B.box(x, Math.min(x1, x + 24), y0, T, -h, h, 1, "lrd"); };
    run(-L, P.gx - P.gw); run(P.gx + P.gw, L); B.box(P.gx - P.gw, P.gx + P.gw, P.y + P.gh, T, -h, h, 1, "lr");
    B.quad([[P.gx - P.gw, y0, -h], [P.gx - P.gw, y0, h], [P.gx - P.gw, P.y + P.gh, h], [P.gx - P.gw, P.y + P.gh, -h]], 1, 0, 0, 0.72); B.quad([[P.gx + P.gw, y0, -h], [P.gx + P.gw, y0, h], [P.gx + P.gw, P.y + P.gh, h], [P.gx + P.gw, P.y + P.gh, -h]], -1, 0, 0, 0.72);
    // the edge: breast high, and a tooth of stone beside every gap
    for (let x = -L; x < L; x += 40) B.box(x, Math.min(L, x + 40), T, T + P.par, -h, lip, 1.04, "lrd");
    const far = PHONE ? 62 : 118; for (let i = Math.floor(-far / P.pit); i * P.pit < far; i++) B.box(i * P.pit, (i + 0.53) * P.pit, T + P.par, T + P.mer, -h, lip, 0.97 + 0.08 * ((i * 7919) % 5) / 4);
    B.box(-L, -far, T + P.par, T + P.par + 0.32, -h, lip, 1, "ld"); B.box(far, L, T + P.par, T + P.par + 0.32, -h, lip, 1, "rd");          // (past that the teeth run together)
    // towers stand out from it, so that nobody at its foot is out of sight
    for (const t of P.towers) {
      if (Math.abs(t) > L) continue; const a = -h - P.td, up = T + 0.75, w = P.tw; B.box(t - w, t + w, y0, up, a, -h + 0.02, 0.98, "db"); B.box(t - w - 0.12, t + w + 0.12, y0, P.y + 0.7, a - 0.12, -h, 0.94, "db");
      for (let i = 0; i < 3; i++) B.box(t - w + i * 1.27, t - w + i * 1.27 + 0.86, up, up + 0.8, a, a + 0.34, 1); for (const s of [-1, 1]) for (const q of [0.62, 1.52]) B.box(t + s * (w - 0.34 / 2) - 0.17, t + s * (w - 0.34 / 2) + 0.17, up, up + 0.8, a + q, a + q + 0.6, 1);
    }
    // the steps down into the square
    for (const st of P.stairs) { const N = 17, d = P.run / N; for (let i = 0; i < N; i++) { const a = st.x + st.s * i * d, b = a + st.s * d; B.box(Math.min(a, b), Math.max(a, b), y0, P.topY((a + b) / 2, h + 1), h, h + P.sw, 0.96 + 0.06 * (i % 2), i ? "d" + (st.s > 0 ? "l" : "r") : "d"); } const a = st.x - st.s * 0.17 * P.run; B.box(Math.min(a, st.x), Math.max(a, st.x), y0, T, h, h + P.sw, 1, "d"); }
    const tex = F.keep(stoneTexture(F.rnd)), mat = F.look(new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, color: 0xf2e6cf })), m = new THREE.Mesh(F.keep(B.done()), mat); m.name = "town-wall"; m.receiveShadow = true; F.root.add(m);
  }

  /* THE GATE: two leaves on their hinges and the bar behind them. It jumps at
     every blow, and in the end one leaf goes down flat and the other hangs. */
  function gateOf(P, F) {
    const K = WAR.ancKit, at = K.mat4, g = new K.Mould(), w = P.gw - 0.04, h = P.gh - 0.05, n = 6;
    for (let i = 0; i < n; i++) g.add(new THREE.BoxGeometry(w / n - 0.012, h - (i % 2) * 0.03, 0.10), i % 2 ? 0x6b4a2c : 0x745232, at((i + 0.5) * w / n, h / 2, 0), (x, y) => 0.72 + 0.28 * cl(y / 1.2, 0, 1));
    for (const y of [0.45, 1.65, 2.80]) { g.add(new THREE.BoxGeometry(w, 0.13, 0.03), 0x4a4c50, at(w / 2, y, 0.06)); g.add(new THREE.BoxGeometry(w, 0.13, 0.03), 0x4a4c50, at(w / 2, y, -0.06)); for (let i = 0; i < 5; i++) g.add(new THREE.SphereGeometry(0.035, 5, 4), 0x6a6c70, at((i + 0.5) * w / 5, y, -0.08)); }
    const geo = F.keep(g.done()), mat = K.vmat(), leaves = [], root = new THREE.Group(); root.name = "town-gate"; root.position.set(P.gx, P.y, P.zOf(-0.55)); if (P.dir < 0) root.rotation.y = PI; F.root.add(root);
    for (const s of [-1, 1]) { const hinge = new THREE.Group(), leaf = new THREE.Mesh(geo, mat); hinge.position.set(s * P.gw, 0.03, 0); hinge.add(leaf); if (s > 0) { leaf.rotation.y = PI; } leaf.name = "gate-leaf"; root.add(hinge); leaves.push(hinge); }
    const b = new K.Mould(); b.add(new THREE.BoxGeometry(P.gw * 2 + 0.3, 0.2, 0.16), 0x5a3e24); const bar = new THREE.Mesh(F.keep(b.done()), mat); bar.position.set(0, 1.42, 0.2); root.add(bar);
    const beam = new K.Mould(); beam.add(new THREE.BoxGeometry(P.gw * 2 + 0.5, 0.34, 0.5), 0x5f442a, at(0, P.gh + 0.02, 0)); root.add(new THREE.Mesh(F.keep(beam.done()), mat));
    return function (dt, G) {
      const j = G.jolt * G.jolt, t = G.t; if (!G.open) { const give = 0.05 + 0.10 * (1 - G.hp / 100); leaves[0].rotation.set(0, -(j * give + 0.015 * (1 - G.hp / 100)), 0); leaves[1].rotation.set(0, j * give + 0.03 * (1 - G.hp / 100), 0); bar.position.y = 1.42 + 0.03 * j; bar.position.z = 0.2 + 0.08 * j; bar.rotation.y = 0; return; }
      if (t > 4 && G.shown) return; G.shown = t > 4;
      if (G.how === "ram") {                            // the left one is torn off its lower hinge, the right one is under everybody's feet
        const k = cl(t / 0.75, 0, 1), f = k * k, s = Math.sin(Math.min(PI, t * 4)) * Math.exp(-t * 1.5); leaves[0].rotation.set(0.05 * f, -1.25 * ease(cl(t / 0.5, 0, 1)) + 0.12 * s, -0.11 * f, "YXZ"); leaves[1].rotation.set(f * (PI / 2 - 0.03) - (k >= 1 ? 0.05 * s : 0), 0.07 * f, 0, "YXZ"); leaves[1].position.y = 0.03 + 0.06 * f; leaves[1].position.z = 0.5 * f;
      } else { const k = ease(cl(t / 1.9, 0, 1)); leaves[0].rotation.set(0, -1.52 * k, 0); leaves[1].rotation.set(0, 1.52 * k, 0); }
      const d = cl(t / 0.5, 0, 1); bar.position.set(-0.5 * d, 1.42 - 1.30 * d * d, 0.2 + 1.3 * d); bar.rotation.set(0, 0.5 * d, 0);
    };
  }

  // ---------------------------------------------------------- the town: a street from the gate, and roofs either side of it
  function houses(P, F) {
    const K = WAR.ancKit, at = K.mat4, dark = 0x3a2c20, wood = 0x6a4a2e, tile = 0xa8593a;
    const roof = function (m, w, d, y, r) { const g = new THREE.BufferGeometry(), a = w / 2 + 0.3, b = d / 2 + 0.3, q = [[-a, y, -b], [a, y, -b], [a, y + r, 0], [-a, y + r, 0], [-a, y, b], [a, y, b]], f = [[0, 3, 2], [0, 2, 1], [4, 5, 2], [4, 2, 3]], p = []; for (const t of f) for (const i of t) p.push(q[i][0], q[i][1], q[i][2]); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); m.add(g, tile, null, (x, yy) => 0.80 + 0.22 * (yy - y) / r); };
    const make = function (w, d, h, two) {
      const m = new K.Mould(), wall = (x, y) => 0.74 + 0.26 * cl(y / 1.3, 0, 1); m.add(new THREE.BoxGeometry(w, h + 1.5, d), 0xe9dcc0, at(0, (h - 1.5) / 2, 0), wall);
      for (const s of [-1, 1]) { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([s * w / 2, h, s * d / 2, s * w / 2, h, -s * d / 2, s * w / 2, h + 1.25, 0], 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute([s, 0, 0, s, 0, 0, s, 0, 0], 3)); m.add(g, 0xe0d2b4); }
      roof(m, w, d, h, 1.3); m.add(new THREE.BoxGeometry(1.05, 2.05, 0.08), wood, at(-w * 0.18, 1.02, d / 2 + 0.02)); m.add(new THREE.BoxGeometry(1.3, 0.16, 0.14), 0x8a7a62, at(-w * 0.18, 2.12, d / 2 + 0.03));
      for (const [x, y] of two ? [[w * 0.28, 1.6], [w * 0.28, 4.0], [-w * 0.22, 4.0]] : [[w * 0.26, 1.7]]) { m.add(new THREE.BoxGeometry(0.62, 0.78, 0.06), dark, at(x, y, d / 2 + 0.01)); m.add(new THREE.BoxGeometry(0.80, 0.09, 0.14), 0x8a7a62, at(x, y - 0.44, d / 2 + 0.03)); }
      m.add(new THREE.BoxGeometry(0.62, 0.72, 0.06), dark, at(0, two ? 4.0 : 1.8, -d / 2 - 0.01)); return F.keep(m.done());
    };
    const low = [], high = [], tint = new THREE.Color(), rows = PHONE ? 4 : 6;
    for (let r = 0; r < rows; r++) for (const s of [-1, 1]) for (let x = 12 + F.rnd() * 2; x < (PHONE ? 60 : 96); x += 9.2 + F.rnd() * 2.6) {
      const b = 29 + r * 12.5 + (F.rnd() - 0.5) * 2.4, two = F.rnd() < 0.42, X = P.gx + s * x, side = x < 15, z = P.zOf(b), ry = side ? -s * PI / 2 : (P.dir > 0 ? PI : 0) + (F.rnd() < 0.3 ? PI : 0); tint.setHSL(0.09 + F.rnd() * 0.03, 0.10 + F.rnd() * 0.22, 0.62 + F.rnd() * 0.16);
      (two ? high : low).push({ x: X, z, y: F.h(X, z) - 0.1, ry: ry + (F.rnd() - 0.5) * 0.12, s: 0.94 + F.rnd() * 0.2, c: tint.clone() });
    }
    const vm = F.look(new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xffffff, side: THREE.DoubleSide })); F.inst(make(7.6, 6.2, 3.1, false), vm, low, "town-low"); F.inst(make(7.0, 6.6, 5.6, true), vm, high, "town-high");
    // heaps of stones along the walk: that is what the watch has been doing since yesterday
    const heap = []; for (let i = -14; i <= 14; i++) { const x = P.cover(P.gx + i * P.pit * 1.5); if (F.rnd() < 0.25) continue; for (let j = 0; j < 5; j++) heap.push({ x: x + (F.rnd() - 0.5) * 0.7, z: P.zOf(-0.70 + F.rnd() * 0.22), y: P.top + 0.12 + (j > 2 ? 0.2 : 0), ry: F.rnd() * 6, rx: F.rnd() * 3, s: 0.8 + F.rnd() * 0.5 }); } F.inst(K.geo("stone"), K.vmat(), heap, "wall-stones");
  }

  WL.build = function (P, F) { masonry(P, F); houses(P, F); return { step: gateOf(P, F) }; };
})();
