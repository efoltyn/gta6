/* ============================================================
   modes/gungame_cover.js: SOMETHING TO GET BEHIND, on the borrowed maps.

   The prison yard and the island's streets were laid out for other games: a
   man crossing either is in the open for forty metres. For a match, and only
   for a match, things that break a sight line stand in the worst of it: road
   barriers, sand bags, stacked blocks, crates. Where is worked out from the
   map as it stands: the walk grid is asked which roomy spots the most open
   ground looks at, the worst is taken, a piece goes across the longest line
   there, nothing else goes within ten metres, and so on. Same map, same
   places, every time. They come with the match and go with it.

   CBZ.ggCover: { plan(N, expo, want), show(pieces, root, floorAt), hide(), up }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const BGU = THREE.BufferGeometryUtils;
  // half length across the line, half depth, height, what it is to a round
  const KIND = {
    barrier: { a: 1.3, b: 0.28, h: 0.86, rm: "concrete" },
    sacks: { a: 1.25, b: 0.34, h: 1.12, rm: "sack" },
    blocks: { a: 1.2, b: 0.32, h: 1.62, rm: "concrete" },
    crates: { a: 0.72, b: 0.72, h: 1.92, rm: "wood", rt: 0.10 },
  };
  const ORDER = ["blocks", "sacks", "barrier", "crates", "barrier", "sacks"];
  let up = null, mats = null;

  function plan(N, expo, want) {
    const list = [];
    for (let j = 2; j < N.h - 2; j += 3) for (let i = 2; i < N.w - 2; i += 3) { const k = j * N.w + i; if (N.walk[k] && N.clear[k] >= 4) list.push({ k, i, j, e: expo(N, k) }); }
    list.sort((p, q) => q.e - p.e || p.k - q.k);
    const out = [];
    for (const c of list) {
      if (out.length >= want || c.e < 13) break;
      let far = true; for (const p of out) if ((p.i - c.i) * (p.i - c.i) + (p.j - c.j) * (p.j - c.j) < 100) { far = false; break; }
      if (!far) continue;
      const a = N.look[c.k];
      out.push({ i: c.i, j: c.j, x: N.x0 + c.i + 0.5, z: N.z0 + c.j + 0.5, acrossX: Math.abs(Math.cos(a)) >= Math.abs(Math.sin(a)), kind: ORDER[out.length % ORDER.length] });
    }
    return out;
  }

  function hash(a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; }
  function build(p, y, B) {
    const K = KIND[p.kind], X = Math.round(p.x * 4), Z = Math.round(p.z * 4);
    const box = function (m, x, yy, z, w, h, d, ry) { const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, yy, z); if (!p.acrossX) g.rotateY(Math.PI / 2); g.translate(p.x, y, p.z); B[m].push(g); };
    if (p.kind === "barrier") { box("conc", 0, 0.15, 0, 2.6, 0.30, 0.56); box("conc", 0, 0.36, 0, 2.6, 0.14, 0.42); box("conc", 0, 0.645, 0, 2.6, 0.43, 0.26); for (const s of [-1, 1]) box("steel", s * 1.1, 0.9, 0, 0.05, 0.1, 0.05); }
    else if (p.kind === "blocks") { for (let r = 0; r < 2; r++) for (const s of [-1, 1]) { const o = (hash(X + r, Z + s, 3) - 0.5) * 0.05; box("conc", s * 0.605 + o, 0.40 + r * 0.81, o, 1.19, 0.79, 0.62); box("steel", s * 0.605 + o, 0.82 + r * 0.81, o, 0.18, 0.05, 0.03); } }
    else if (p.kind === "sacks") {
      for (let r = 0; r < 7; r++) { const n = r % 2 ? 4 : 5, L = n * 0.5; for (let i = 0; i < n; i++) for (const s of [-1, 1]) { if (r > 4 && s > 0 && hash(X + i, Z + r, 7) < 0.3) continue; const q = hash(X + i * 3 + r, Z + s, 5); const g = new THREE.BoxGeometry(0.5, 0.17, 0.33, 3, 1, 2), v = g.attributes.position; for (let m = 0; m < v.count; m++) { const e = Math.max(Math.abs(v.getX(m)) / 0.25, Math.abs(v.getZ(m)) / 0.165); v.setY(m, v.getY(m) * (e > 0.95 ? 0.6 : 1.05)); } g.computeVertexNormals(); g.rotateY((q - 0.5) * 0.14); g.translate(-L / 2 + 0.25 + i * 0.5, 0.085 + r * 0.16, s * (0.17 - r * 0.012)); if (!p.acrossX) g.rotateY(Math.PI / 2); g.translate(p.x, y, p.z); B[q < 0.5 ? "sackA" : "sackB"].push(g); } }
    } else {
      const one = function (cx, cy, cz, s, ry) { box("wood", cx, cy + s / 2, cz, s, s, s, ry); for (const e of [-1, 1]) for (const u of [0.05, s - 0.05]) { box("woodD", cx, cy + u, cz + e * s / 2, s + 0.02, 0.09, 0.03, 0); box("woodD", cx + e * s / 2, cy + u, cz, 0.03, 0.09, s + 0.02, 0); } };
      one(0, 0, 0, 1.36, 0); one(0.1, 1.36, -0.06, 0.55, 0);
      box("wood", -0.34, 1.52, 0.2, 0.5, 0.32, 0.6);
    }
    // the box to bodies, eyes and rounds
    const hx = p.acrossX ? K.a : K.b, hz = p.acrossX ? K.b : K.a, m = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, K.h, hz * 2), mats.conc);
    m.position.set(p.x, y + K.h / 2, p.z); m.updateMatrix(); m.matrixWorld.copy(m.matrix); m.matrixAutoUpdate = false; m.userData.gg = true;
    return { minX: p.x - hx, maxX: p.x + hx, minZ: p.z - hz, maxZ: p.z + hz, y0: y, y1: y + K.h, rm: K.rm, rt: K.rt || 0, noStep: true, ref: m };
  }
  function show(pieces, root, floorAt) {
    hide();
    if (!pieces || !pieces.length) return;
    if (!mats) {
      const kit = CBZ.prisonKit, L = (c, n) => { const m = new THREE.MeshLambertMaterial({ color: c }); m._shared = true; m.name = n; return m; };
      mats = { conc: kit && kit.skin ? kit.skin("concrete", 0xa39d92) : L(0xa39d92, "concrete"), steel: L(0x4a4d50, "steel"), sackA: L(0xb0a180, "sack cloth"), sackB: L(0xa29474, "sack cloth"), wood: L(0x9c7a4e, "crate wood"), woodD: L(0x7d6040, "crate wood") };
    }
    const B = { conc: [], steel: [], sackA: [], sackB: [], wood: [], woodD: [] }, cols = [], grp = new THREE.Group(); grp.name = "gg-cover";
    for (const p of pieces) cols.push(build(p, floorAt(p.x, p.z), B));
    for (const k in B) { if (!B[k].length) continue; const g = BGU.mergeGeometries(B[k]); if (k === "conc" && CBZ.prisonKit && CBZ.prisonKit.worldUV) CBZ.prisonKit.worldUV(g, 2); const m = new THREE.Mesh(g, mats[k]); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = "gg-cover-" + k; grp.add(m); }
    root.add(grp); grp.updateMatrixWorld(true);
    if (CBZ.colliderAddMany) CBZ.colliderAddMany(cols); else for (const c of cols) CBZ.colliders.push(c);
    for (const c of cols) CBZ.losBlockers.push(c.ref);
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); if (CBZ.losGridDirty) CBZ.losGridDirty();
    API.up = up = { grp, cols };
  }
  function hide() {
    if (!up) return;
    if (up.grp.parent) up.grp.parent.remove(up.grp);
    up.grp.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(up.cols);
    const S = new Set(up.cols.map((c) => c.ref)), L = CBZ.losBlockers; let w = 0; for (let i = 0; i < L.length; i++) if (!S.has(L[i])) L[w++] = L[i]; L.length = w;
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); if (CBZ.losGridDirty) CBZ.losGridDirty();
    API.up = up = null;
  }
  const API = CBZ.ggCover = { plan, show, hide, up: null };
})();
