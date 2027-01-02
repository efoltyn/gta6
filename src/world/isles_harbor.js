/* ============================================================
   world/isles_harbor.js — THE QUAY AT WORK: who earns a living on it, what
   is bought and sold there, and what goes wrong.

   THE STALL       every island has a trader under an awning on the quay. She
                   sells what her island makes and buys what it lacks, by the
                   crate, off the table in front of her. Her prices are chalked
                   on a board: they sag as you unload the same thing on her and
                   come back over a day or two; now and then an island runs out
                   of something and pays double. Shut at night, under a tarp.
   THE FISHERMEN   (the harbor islands) out before dawn, home at mid morning
                   with the catch. One hands the crates up onto the quay, the
                   other carries them to the stall; carry some and you are
                   paid. Then the nets, then the bar.
   THE FREIGHT     (the islands that do not fish) in at nine with what the
                   island has to send for, unloaded the same way, gone at one.
   AMOS            built the davit your boat is lowered in with, planes his
                   boards when nobody needs him, wants paying for his timber.
   CUSTOMS         walks the quay by day and looks into boats. Rum with no
                   duty stamp he takes, and there is a fine on it; a fine left
                   to stand he takes in crates. Four cases over the jetty and
                   he has heard of it, and comes down there at night.
   THE JETTY       after dark somebody stands at the end of it with cases that
                   have no stamp; on the islands that lack them somebody else
                   stands there and buys.
   THE LIGHT       has a keeper. He sits by it in the day, goes in at dusk and
                   it is lit; with him dead it stays dark.
   THE LOST BOAT   some mornings a boat has not come home, and his sister
                   stands on the quay. He is out there, waving.

   Everybody here is world/isles_life.js's folk; every crate is
   world/isles_goods.js's. Nothing is announced: it is on the board, or
   somebody says it, or you see it.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.islesLife) return;
  const THREE = window.THREE, g = CBZ.game, G = CBZ.islesGoods, L = CBZ.islesLife, ease = G.ease, wrap = G.wrap;
  const M = CBZ.islesMoves;
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const hash = function (a, b, c) { return CBZ.hash01 ? CBZ.hash01(a, b, c) : (((a * 73856093) ^ (b * 19349663) ^ (c * 83492791)) >>> 0) / 4294967296; };
  function near(x, z, r) { return L.near(x, z, r); }
  function snd(n, x, z, v) { const P = CBZ.player.pos; L.sfx(n, { dist: Math.hypot(P.x - x, P.z - z), volume: v == null ? 1 : v }); }

  /* ---- WHO IS WHO, island by island ---------------------------------------- */
  const CAST = {
    "port-royal": { trader: ["Marisol", "f"], customs: ["Officer Bell", "m"], keeper: ["Tobias", "m"], skipper: ["Elias", "m"], hand: ["Dario", "m"], night: ["Quint", "m"] },
    "highgate":   { trader: ["Celeste", "f"], customs: ["Officer Pryce", "f"], keeper: ["Ansel", "m"], carrier: ["Ruben", "m"], mate: ["Ike", "m"], night: ["Vance", "m"] },
    "palm-cay":   { trader: ["Winston", "m"], customs: ["Officer Dunn", "m"], keeper: ["Hattie", "f"], carrier: ["Delphine", "f"], mate: ["Cole", "m"], night: ["Lyle", "m"] },
    "ironworks":  { trader: ["Bruno", "m"], customs: ["Officer Sato", "m"], keeper: ["Orrin", "m"], carrier: ["Harlan", "m"], mate: ["Pete", "m"], night: ["Moss", "m"] },
    "saint-anne": { trader: ["Odette", "f"], customs: ["Officer Reyes", "f"], keeper: ["Cyril", "m"], skipper: ["Mateo", "m"], hand: ["Joss", "m"], night: ["Silas", "m"] },
  };
  const PLACE = { "port-royal": "Port Royal", "highgate": "Highgate", "palm-cay": "Palm Cay", "ironworks": "Ironworks", "saint-anne": "Saint Anne" };

  /* ---- WHAT A CRATE IS WORTH, and where it is made -------------------------- */
  const WORTH = {
    fish:     { "port-royal": 30, "saint-anne": 34, "highgate": 66, "palm-cay": 74, "ironworks": 60 },
    fruit:    { "palm-cay": 22, "saint-anne": 26, "port-royal": 42, "highgate": 54, "ironworks": 50 },
    rum:      { "saint-anne": 55, "port-royal": 82, "highgate": 118, "palm-cay": 126, "ironworks": 98 },
    medicine: { "highgate": 90, "port-royal": 146, "palm-cay": 134, "ironworks": 160, "saint-anne": 168 },
    cement:   { "ironworks": 28, "port-royal": 48, "palm-cay": 72, "saint-anne": 66, "highgate": 60 },
    fuel:     { "ironworks": 40, "port-royal": 66, "saint-anne": 82, "palm-cay": 78, "highgate": 62 },
  };
  // what comes up in a pot, a lobster at a time (isles_pots.js), and what the pot itself costs you new
  const CATCH = { lobster: { "port-royal": 16, "saint-anne": 15, "highgate": 34, "palm-cay": 38, "ironworks": 22 } }, POT = 18, HISPOT = 8;
  function nameOf(k) { return k === "lobster" ? "Lobster" : G.GOODS[k].name; }
  const MAKES = { "port-royal": ["fish"], "highgate": ["medicine"], "palm-cay": ["fruit"], "ironworks": ["cement", "fuel"], "saint-anne": ["rum", "fish"] };
  const KINDS = Object.keys(WORTH);
  const DARK = { buy: 30, "highgate": 130, "palm-cay": 142, "ironworks": 112 };          // no stamp: what it costs on the jetty, and who pays what
  function mkt(isle) { const M = L.state().mkt; return M[isle] || (M[isle] = {}); }
  // the push you gave the price, dying away (half of it in 0.9 of a day)
  function push(isle, k) { const r = mkt(isle)[k]; if (!r) return 0; return r[0] * Math.pow(0.5, Math.max(0, L.days() - r[1]) / 0.9); }
  function shove(isle, k, d) { mkt(isle)[k] = [clamp(push(isle, k) + d, -0.62, 0.6), +L.days().toFixed(4)]; }
  // a shortage: two days of it, one good on one island at a time
  function shortOf(isle) { const n = Math.floor(L.days() / 2), i = Object.keys(PLACE).indexOf(isle); if (hash(n, i, 91) > 0.42) return null; const L2 = KINDS.filter(function (k) { return MAKES[isle].indexOf(k) < 0; }); return L2[Math.floor(hash(n, i, 92) * L2.length) % L2.length]; }
  function price(isle, k) {
    const base = (WORTH[k] || CATCH[k] || {})[isle]; if (!base) return 0;
    const day = Math.floor(L.days()), wob = 1 + (hash(day, KINDS.indexOf(k), Object.keys(PLACE).indexOf(isle) + 5) - 0.5) * 0.16;
    return Math.max(4, Math.round(base * wob * (1 + push(isle, k)) * (shortOf(isle) === k ? 1.9 : 1)));
  }
  function makes(isle, k) { return MAKES[isle].indexOf(k) >= 0; }
  // the board is for everybody. What she takes from you, or gives you, leans a little with what she thinks of you
  function yours(isle, k, sell) { const f = clamp(L.mem("trader:" + isle).like || 0, -5, 5) * 0.016; return Math.max(1, Math.round(price(isle, k) * (sell ? 1 + f : 1 - f))); }

  /* ---- THINGS IN ROWS ------------------------------------------------------- */
  function Stack(o) {
    const S = CBZ.islesGoods.GOODS[o.kind || "fish"];
    this.x = o.x; this.y = o.y; this.z = o.z; this.cols = o.cols || 3; this.high = o.high || 3; this.kind = o.kind || null; this.gap = (o.w || S.w) + 0.06; this.items = new Array(this.cols * this.high).fill(null); this.use = o.use || null; this.held = 0;
  }
  Stack.prototype.spot = function (i) {
    const c = i % this.cols, r = (i / this.cols) | 0, under = r ? this.items[i - this.cols] : null;
    return { x: this.x + (c - (this.cols - 1) / 2) * this.gap, y: under ? under.y + under.spec.h : this.y, z: this.z, yaw: Math.PI + (((i * 7) % 5) - 2) * 0.02, i: i, under: under };
  };
  Stack.prototype.free = function () { for (let i = 0; i < this.items.length; i++) if (!this.items[i] && (i < this.cols || (this.items[i - this.cols] && this.items[i - this.cols] !== true && !this.items[i - this.cols].held))) return this.spot(i); return null; };
  Stack.prototype.set = function (i, it) { this.items[i] = it; it.stack = this; it.cell = i; it.use = this.use; const self = this; it.off = function () { self.items[i] = null; it.stack = null; self.tops(); }; this.tops(); };
  Stack.prototype.tops = function () { for (let i = 0; i < this.items.length; i++) { const it = this.items[i]; if (it && it !== true) { const up = this.items[i + this.cols]; it.under = up && up !== true ? up : null; } } };
  Stack.prototype.fill = function (n, own) { for (let k = 0; k < n; k++) { const s = this.free(); if (!s) return; this.set(s.i, G.item(this.kind, { x: s.x, y: s.y, z: s.z, yaw: s.yaw, own: own || "stall" })); } };
  Stack.prototype.count = function () { let n = 0; for (const it of this.items) if (it && it !== true) n++; return n; };
  Stack.prototype.top = function () { for (let i = this.items.length - 1; i >= 0; i--) if (this.items[i] && this.items[i] !== true && !this.items[i].held) return this.items[i]; return null; };
  Stack.prototype.clear = function () { for (let i = 0; i < this.items.length; i++) { if (this.items[i] && this.items[i] !== true) G.remove(this.items[i]); this.items[i] = null; } };

  /* ---- THE QUAY, dressed ----------------------------------------------------- */
  let Q = null, marketDay = -1;            // what stands on the island in force, and the day it was last stocked for
  const C = { wood: 0x7a5c3b, pale: 0xb99663, iron: 0x3a4147, rope: 0xb7a27a, net: 0x3d6b62 };
  function place(A) {
    const q = L.quay(A); if (!q) return;
    const top = q.top, X = function (v) { return q.x0 + v; }, Z = function (v) { return q.z1 + v; };
    const grp = new THREE.Group(); grp.name = "isle-harbor"; grp.userData.dynamic = true; A.root.add(grp);
    Q = { A: A, id: A.id, q: q, top: top, X: X, Z: Z, grp: grp, cast: CAST[A.id] || {}, cols: [], stock: {}, tarps: [], shut: false, jobs: [], over: [], t: 0 };
    const P = [], hour = L.hour();
    /* the stall: four posts, a striped awning, a table with the scale on it */
    const sx = X(89), sz = Z(-7.8);
    Q.stall = { x: sx, z: sz, tx: X(89.3), tz: Z(-6.55), ty: top + 0.80 };
    for (const dx of [-2.6, 2.6]) for (const dz of [-1.5, 1.5]) P.push(G.cyl(0.045, 0.05, dz < 0 ? 2.75 : 2.35, 7, C.pale, sx + dx, top + (dz < 0 ? 1.375 : 1.175), sz + dz));
    for (const dz of [-1.5, 1.5]) P.push(G.box(5.4, 0.06, 0.06, C.pale, sx, top + (dz < 0 ? 2.72 : 2.32), sz + dz));
    P.push(G.box(4.1, 0.055, 0.86, C.pale, Q.stall.tx, top + 0.77, Q.stall.tz));
    for (const dx of [-1.9, 0, 1.9]) for (const dz of [-0.34, 0.34]) P.push(G.box(0.08, 0.75, 0.08, C.wood, Q.stall.tx + dx, top + 0.375, Q.stall.tz + dz));
    // the scale at the end of the table: a plate on its box and a dial over it
    P.push(G.box(0.46, 0.06, 0.40, C.iron, Q.stall.tx - 1.62, top + 0.83, Q.stall.tz), G.box(0.06, 0.46, 0.06, C.iron, Q.stall.tx - 1.62, top + 1.06, Q.stall.tz - 0.24), G.cyl(0.15, 0.15, 0.05, 16, 0xe8e2d0, Q.stall.tx - 1.62, top + 1.36, Q.stall.tz - 0.21, Math.PI / 2), G.box(0.012, 0.11, 0.01, 0x9c2f23, Q.stall.tx - 1.60, top + 1.39, Q.stall.tz - 0.18));
    // pallets the goods stand on
    const pal = function (x, z, w) { for (const d of [-0.18, 0, 0.18]) P.push(G.box(w, 0.03, 0.13, C.pale, x, top + 0.115, z + d)); for (const d of [-w / 2 + 0.06, 0, w / 2 - 0.06]) P.push(G.box(0.09, 0.10, 0.50, C.wood, x + d, top + 0.05, z)); };
    pal(X(83.4), Z(-8.5), 2.0); pal(X(94.6), Z(-8.5), 2.0); if (MAKES[A.id].length > 1) pal(X(80.9), Z(-8.5), 2.0); if (Q.cast.skipper) pal(X(77.6), Z(-8.5), 2.1);
    // a tub of sea water at the end of the table for what is alive
    { const tx = Q.stall.tx - 0.93, tz = Q.stall.tz - 0.16, y = top + 0.80, W = 0.44, D = 0.40, H = 0.19; P.push(G.box(W, 0.015, D, 0x2f6f78, tx, y + 0.008, tz), G.box(W, 0.012, D, 0x3f7f8f, tx, y + H - 0.07, tz)); for (const e of [-1, 1]) P.push(G.box(0.018, H, D, 0x2f6f78, tx + e * W / 2, y + H / 2, tz), G.box(W, H, 0.018, 0x2f6f78, tx, y + H / 2, tz + e * D / 2)); Q.tub = { x: tx, y: y + H - 0.055, z: tz, in: [] }; }
    // the chalk board on its legs, facing the sea
    const bx = X(85.7), bz = Z(-5.5);
    for (const dx of [-0.42, 0.42]) { const a = G.box(0.05, 1.42, 0.05, C.wood, 0, 0, 0); a.rotateX(-0.16); a.translate(bx + dx, top + 0.70, bz + 0.02); P.push(a); const b = G.box(0.04, 1.36, 0.04, C.wood, 0, 0, 0); b.rotateX(0.24); b.translate(bx + dx, top + 0.67, bz - 0.24); P.push(b); }
    /* net posts and the catch line, for the harbors that fish */
    if (Q.cast.skipper) {
      for (const dx of [0, 3.2, 6.4]) P.push(G.cyl(0.05, 0.06, 1.95, 7, C.wood, X(97.6) + dx, top + 0.97, Z(-5.2)));
      P.push(G.cyl(0.022, 0.022, 6.7, 6, C.rope, X(100.8), top + 1.86, Z(-5.2), 0, Math.PI / 2));
      for (const x of [99.1, 102.5]) P.push(G.box(0.46, 0.40, 0.38, 0x8a6a45, X(x), top + 0.20, Z(-4.42)), G.box(0.48, 0.03, 0.40, C.pale, X(x), top + 0.415, Z(-4.42)));
      for (let i = 0; i < 4; i++) P.push(G.ball(0.085, i % 2 ? 0xd9772b : 0xe6c33e, X(97.9 + i * 0.2), top + 0.09, Z(-5.6 + (i % 2) * 0.17)));
      Q.net = netMesh(X(97.6), X(104), top, Z(-5.2)); grp.add(Q.net);
    }
    // the keeper's chair and his line, at the foot of the light
    const H = L.harbour(A), lt = H && H.lighthouse;
    if (lt) {
      const crest = G.floorY(lt.x + 3.1, lt.z - 1.0, 3); Q.light = { x: lt.x, z: lt.z, y: crest, face: Math.atan2(A.center.x - lt.x, A.center.z - lt.z), chair: { x: lt.x + 3.1, z: lt.z - 1.0 } };
      const c = Q.light.chair, y = G.floorY(c.x, c.z, crest + 0.5); Q.light.cy = y;
      P.push(G.box(0.46, 0.04, 0.44, C.pale, c.x, y + 0.44, c.z), G.box(0.46, 0.50, 0.04, C.pale, c.x, y + 0.72, c.z + 0.21)); for (const dx of [-0.2, 0.2]) for (const dz of [-0.19, 0.19]) P.push(G.box(0.045, 0.44, 0.045, C.wood, c.x + dx, y + 0.22, c.z + dz));
      P.push(G.cyl(0.13, 0.11, 0.24, 9, 0x6f7b82, c.x - 0.55, y + 0.12, c.z - 0.1));
    }
    // a lamp at the end of the west jetty, for whoever stands there
    const J = H && (H.jetties || H.piers || []).filter(function (p) { return p.kind !== "cargo"; })[0];
    if (J) Q.jetty = { x: (J.x0 + J.x1) / 2, z: J.z1 - 1.6, y: J.deck, z0: J.z0 };

    const m = new THREE.Mesh(G.merge(P), G.material()); m.geometry._shared = false; m.castShadow = m.receiveShadow = true; grp.add(m);
    grp.add(awning(sx, top, sz)); Q.board = chalk(bx, top, bz); grp.add(Q.board);
    const col = function (x0, x1, z0, z1, y1, o) { Q.cols.push(Object.assign({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0: top, y1: top + y1, ref: null, noBreach: true, noStep: true }, o || {})); };
    col(Q.stall.tx - 2.05, Q.stall.tx + 2.05, Q.stall.tz - 0.43, Q.stall.tz + 0.43, 0.8);
    for (const dx of [-2.6, 2.6]) for (const dz of [-1.5, 1.5]) col(sx + dx - 0.07, sx + dx + 0.07, sz + dz - 0.07, sz + dz + 0.07, 2.4);
    col(bx - 0.45, bx + 0.45, bz - 0.28, bz + 0.12, 1.3);
    if (Q.net) for (const x of [99.1, 102.5]) col(X(x) - 0.24, X(x) + 0.24, Z(-4.42) - 0.2, Z(-4.42) + 0.2, 0.42);
    if (CBZ.colliderAddMany) CBZ.colliderAddMany(Q.cols);

    /* what there is to sell this morning */
    const xs = [83.4, 80.9]; MAKES[A.id].forEach(function (k, i) {
      const st = Q.stock[k] = new Stack({ kind: k, x: X(xs[i]), y: top + 0.13, z: Z(-8.5), cols: 3, high: k === "cement" ? 5 : k === "fuel" ? 2 : 3, use: buyIt });
      st.fill(k === "fish" ? 3 : 6 + ((hash(Math.floor(L.days()), i, 17) * 3) | 0));
      Q.tarps.push(tarp(st));
    });
    if (Q.cast.skipper) { const st = Q.stock.pot = new Stack({ kind: "pot", x: X(77.6), y: top + 0.13, z: Z(-8.5), cols: 3, high: 1, use: buyIt }); st.fill(3); Q.tarps.push(tarp(st)); }
    Q.bought = new Stack({ kind: "rum", w: 0.60, x: X(94.6), y: top + 0.13, z: Z(-8.5), cols: 3, high: 3, use: shelved }); Q.tarps.push(tarp(Q.bought));
    Q.table = [null, null, null];
    Q.shut = !(hour >= 6.8 && hour < 19.2); for (const t of Q.tarps) { t.k = Q.shut ? 1 : 0; cover(t); }
    marketDay = Math.floor(L.days()); fleet(hour);
  }
  // canvas of the awning: two slopes in stripes with a scalloped front
  function awning(x, y, z) {
    const L2 = [], W = 5.5, n = 11; for (let i = 0; i < n; i++) { const c = i % 2 ? 0xe9e2cf : 0x2f6f78, px = x - W / 2 + (i + 0.5) * W / n; const a = G.box(W / n, 0.02, 3.35, c, 0, 0, 0); a.rotateX(0.13); a.translate(px, y + 2.55, z + 0.05); L2.push(a); L2.push(G.box(W / n, 0.20, 0.015, c, px, y + 2.24, z + 1.70), G.cyl(W / n / 2, W / n / 2, 0.015, 10, c, px, y + 2.14, z + 1.70, Math.PI / 2)); }
    const m = new THREE.Mesh(G.merge(L2), G.material()); m.geometry._shared = false; m.castShadow = true; m.receiveShadow = true; return m;
  }
  // a net hung over a line: real meshes in a wave, thin lines in one buffer
  function netMesh(x0, x1, y, z) {
    const p = [], n = 44, r = 12, at = function (i, j) { const u = i / n, v = j / r, drop = 1.50 + 0.16 * Math.sin(u * 21); return [x0 + 0.12 + (x1 - x0 - 0.24) * u + 0.05 * Math.sin(j * 1.3 + i), y + 1.84 - 0.05 * Math.sin(u * Math.PI * 2) - drop * v, z + 0.10 * Math.sin(u * 34 + v * 2) * v + 0.10 * v]; };
    for (let j = 0; j < r; j++) for (let i = 0; i < n; i++) { const a = at(i, j), b = at(i + 1, j + 1), c = at(i + 1, j), d = at(i, j + 1); p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); const m = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: C.net })); m.name = "isle-net"; return m;
  }
  function tarp(st) {
    const w = st.cols * st.gap + 0.16, geo = new THREE.BoxGeometry(w, 1, 0.66, 8, 4, 3), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), yy = p.getY(i) + 0.5, zz = p.getZ(i), f = 1 - yy; p.setXYZ(i, x * (1 + 0.05 * f + 0.02 * Math.sin(zz * 19 + yy * 5)), yy + 0.02 * Math.sin(x * 9 + zz * 7), zz * (1 + 0.12 * f + 0.05 * Math.sin(x * 8 + yy * 4))); }
    geo.computeVertexNormals(); if (!Q.tarpM) Q.tarpM = new THREE.MeshLambertMaterial({ color: 0x47614c });
    const m = new THREE.Mesh(geo, Q.tarpM); m.castShadow = true; m.userData.dynamic = true; m.position.set(st.x, st.y - 0.1, st.z); Q.grp.add(m); return { st: st, m: m, k: 0 };
  }
  function cover(t) { let h = 0.12; for (const it of t.st.items) if (it && it !== true) h = Math.max(h, it.y + it.spec.h - t.st.y + (it.gear ? 0.42 : 0.13)); t.m.visible = t.k > 0.02; t.m.scale.set(1, h * (0.25 + 0.75 * t.k), Math.max(0.05, t.k)); t.m.position.z = t.st.z - 0.34 * (1 - t.k); }

  /* the board: chalk on slate, written again only when a price moved */
  function chalk(x, y, z) {
    const cv = document.createElement("canvas"); cv.width = 256; cv.height = 340; const tex = new THREE.CanvasTexture(cv); tex.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 1.14), new THREE.MeshLambertMaterial({ map: tex })); m.position.set(x, y + 0.80, z + 0.055); m.rotation.x = -0.16; m.name = "isle-board"; m.userData.dynamic = true; m.userData.cv = cv; m.userData.tex = tex; return m;
  }
  function write() {
    const b = Q.board, d = b.userData, id = Q.id, sh = shortOf(id), rows = KINDS.concat("lobster").map(function (k) { return [k, price(id, k)]; }), key = rows.join("|") + sh; if (d.key === key) return; d.key = key;
    const c = d.cv.getContext("2d"), W = 256, H = 340; if (!c) return;
    c.fillStyle = "#23292a"; c.fillRect(0, 0, W, H); c.fillStyle = "rgba(255,255,255,0.05)"; for (let i = 0; i < 26; i++) c.fillRect((i * 67) % W, (i * 113) % H, 40 + (i * 31) % 70, 3);
    c.strokeStyle = "#7a5c3b"; c.lineWidth = 12; c.strokeRect(0, 0, W, H);
    let y = 41; const head = function (t) { c.fillStyle = "#e8d98a"; c.font = "bold 24px 'Trebuchet MS', Arial, sans-serif"; c.textAlign = "left"; c.fillText(t, 24, y); y += 31; };
    const line = function (r) { c.fillStyle = "#f2efe6"; c.font = "23px 'Trebuchet MS', Arial, sans-serif"; c.textAlign = "left"; c.fillText(nameOf(r[0]), 28, y); c.textAlign = "right"; c.fillText("$" + r[1], W - 26, y); if (sh === r[0]) { c.strokeStyle = "#f2efe6"; c.lineWidth = 3; c.beginPath(); c.moveTo(W - 84, y + 7); c.lineTo(W - 22, y + 5); c.moveTo(W - 80, y + 12); c.lineTo(W - 24, y + 11); c.stroke(); } y += 28; };
    head("SELLING"); rows.filter(function (r) { return makes(id, r[0]); }).forEach(line); y += 10; head("BUYING"); rows.filter(function (r) { return !makes(id, r[0]); }).forEach(line);
    d.tex.needsUpdate = true;
  }

  /* ---- YOU AND THE STALL ----------------------------------------------------- */
  function trader() { return Q && L.person("trader:" + Q.id); }
  function minding() { const t = trader(); return !!(t && t.ped && !(t.off > 0) && !Q.shut); }
  function buyIt(it) {
    if (!Q || it.job) return null;
    if (!minding()) return takeIt(it);
    const pot = it.kind === "pot", n = pot ? POT : yours(Q.id, it.kind, false);
    return { label: "Buy $" + n, before: function () {
      const t = trader(); if (refuses(t)) return false;
      if (!L.pay(n)) { L.say(t, "That one is $" + n + ".", { act: "refuse" }); return false; }
      it.own = "mine"; it.use = null; L.like(t.id, 0.1); t.sold = true;
      if (!pot) shove(Q.id, it.kind, 0.045); else if (!L.knows(t.id, "pots")) { L.knows(t.id, "pots", 1); L.say(t, "Drop it along the rocks. Give it half a day.", { act: "tell" }); }
      return true;
    } };
  }
  // nobody at the stall: whoever wants to, takes
  function takeIt(it) { return { label: "Take", before: function () { it.own = "mine"; it.use = null; stolen(it, "trader:" + Q.id); return true; } }; }
  // what she has bought is not for sale
  function shelved(it) { return minding() ? null : takeIt(it); }
  // she does not deal with somebody who owes her, or whom she cannot stand
  function refuses(t) { const n = L.debt(t.id); if (n) L.say(t, "First the $" + n + ".", { act: "refuse" }); else if ((L.mem(t.id).like || 0) <= -6) L.say(t, "Not to you.", { act: "refuse" }); else return false; return true; }
  /* Somebody who sees it shouts it, and from then on you owe for it. Not seen,
     it is a crate short in the evening's count, and that is all she knows. */
  function stolen(it, whose) {
    const x = it.x, z = it.z; let saw = null;
    for (const p of L.persons()) { const q = p.ped; if (!q || q.dead || p.off > 0 || !sees(q, x, z, 24)) continue; saw = p; if (p.id === whose) break; }
    if (!saw) { L.knows(whose, "short", 1); return; }
    L.like(whose, -3); L.debt(whose, it.kind === "pot" ? POT : price(Q.id, it.kind) || 30); L.say(saw, "Thief!", { act: "stop", ear: 50 });
    if (CBZ.cityCrime) { try { CBZ.cityCrime(45, { x: x, z: z, type: "theft" }); } catch (e) {} }
  }
  function shortLine(p) { if (!L.knows(p.id, "short")) return null; L.knows(p.id, "short", null); return "I am one short. I count every night."; }
  const TABLE = [0.55, -0.15, 1.35];      // where a crate goes on her table
  G.spots(function (it, px, pz) {
    if (!Q || it.kind === "board") return null;
    const S2 = Q.stall, out = [];
    if (it.own === "job") {                                                           // a crate you said you would carry
      const st = pile(it), s = st.free(); if (s && Math.hypot(st.x - px, st.z - pz) < 3.4) { s.label = "Put with the rest"; s.reach = 2.6; s.done = function (q) { q.job = false; q.own = "stall"; st.set(s.i, q); if (!fishes()) shove(Q.id, q.kind, -0.04); paidHand(); }; out.push(s); }
      return out;
    }
    if (it.kind !== "dark" && !makes(Q.id, it.kind) && minding() && Math.hypot(S2.tx - px, S2.tz - pz) < 3.6) {
      // a pot goes by the tub: what is in it is sold, and it is yours again when she has had it out
      const pot = it.kind === "pot", k = pot ? it.q & 7 : 1; let i = pot ? (Q.table[1] ? -1 : 1) : Q.table.findIndex(function (q) { return !q; });
      if (i >= 0 && k && (pot || Q.bought.free())) {
        const n = k * yours(Q.id, pot ? "lobster" : it.kind, true);
        out.push({ x: S2.tx + TABLE[i], y: S2.ty, z: S2.tz + (pot ? 0 : 0.10), yaw: Math.PI, label: "Sell $" + n, reach: 2.4,
          before: function () { const t = trader(); if (refuses(t)) return false; if (pot && (it.q & HISPOT) && Q.cast.skipper) { L.say(t, "Blue float. That is " + Q.cast.skipper[0] + "'s pot.", { act: "refuse" }); const sk = "skipper:" + Q.id; if (!L.debt(sk)) L.debt(sk, 45); L.like(sk, -3); L.like(t.id, -2); return false; } Q.table[i] = true; return true; },
          done: function (q) { q.own = "stall"; q.back = false; q.use = function () { return null; }; Q.table[i] = q; q.off = function () { Q.table[i] = null; }; q.paid = n; } });
      }
    }
    if (it.kind === "dark" && Q.night && Q.night.buys && Q.night.p.ped && !(Q.night.p.off > 0) && Math.hypot(Q.jetty.x - px, Q.jetty.z - pz) < 4) {
      const s = Q.night.pile.free(), n = DARK[Q.id]; if (s) { s.label = "Sell $" + n; s.reach = 3; s.done = function (q) { q.own = "night"; Q.night.pile.set(s.i, q); heardOf(); L.earn(n); L.like(Q.night.p.id, 1); L.say(Q.night.p, L.mem(Q.night.p.id).like > 4 ? "Same as ever. Go." : "Never saw you.", { act: "tell" }); }; out.push(s); }
    }
    return out;
  });

  /* ---- THE TRADER ------------------------------------------------------------- */
  const OPEN = [6.8, 19.2];
  function best(isle) { let k = null, w = null, r = 0; for (const m of MAKES[isle]) for (const i in PLACE) { if (i === isle) continue; const q = price(i, m) / price(isle, m); if (q > r) { r = q; k = m; w = i; } } return { k: k, w: w }; }
  function traderDef(id, who) {
    return { id: "trader:" + id, isle: id, name: who[0], gender: who[1], job: "stall trader", outfit: null,
      at: function (h) { return Q && h >= OPEN[0] - 0.3 && h < OPEN[1] + 0.5 ? { x: Q.stall.tx + 0.2, z: Q.stall.tz - 0.95, yaw: 0 } : null; },
      get from() { return { x: Q.X(66), z: Q.q.z0 + 3 }; },
      day: function* (p) {
        const post = { x: Q.stall.tx + 0.2, z: Q.stall.tz - 0.95 };
        if (Q.shut) { for (const t of Q.tarps) yield* pull(p, t, 0); Q.shut = false; }
        yield* L.walk(p, post.x, post.z, { stop: 0.2, face: 0 });
        while ((L.hour() < OPEN[1] && L.hour() >= OPEN[0] - 0.4) || Q.table.some(waiting)) {
          const it = Q.table.find(waiting);
          if (it) { yield* L.walk(p, it.x, Q.stall.tz - 0.92, { stop: 0.14, face: 0 });
            if (it.paid) { yield* L.pose(p, "table", 0.7, 0); if (it.kind === "pot") shove(Q.id, "lobster", -0.03 * (it.q & 7)); else shove(Q.id, it.kind, -0.075); L.earn(it.paid); it.paid = 0; const m = L.mem(p.id); m.n = (m.n | 0) + 1; L.like(p.id, 0.25); if (m.n === 1 || m.n % 5 === 0) L.say(p, m.n === 1 ? "Good. We were out." : "You keep us going.", { act: "thanks" }); }
            if (it.kind === "pot") { yield* intoTub(p, it); continue; }
            const s = Q.bought.free(); if (s && (yield* L.lift(p, it, { stay: true }))) { Q.bought.items[s.i] = true; yield* L.path(p, [[Q.stall.tx + 2.45, Q.stall.tz - 0.95], [s.x, s.z + 0.62]]); const ok = yield* L.put(p, s); Q.bought.items[s.i] = null; if (ok) Q.bought.set(s.i, it); }
            yield* L.path(p, [[Q.stall.tx + 2.45, Q.stall.tz - 0.95], [post.x, post.z]], {}); continue;
          }
          if (p.sold) { p.sold = false; yield* L.pose(p, "deal", 1.0, 0); }
          const P = CBZ.player.pos, d = Math.hypot(P.x - p.ped.pos.x, P.z - p.ped.pos.z);
          yield* L.pose(p, d < 6 ? "table" : (Math.floor(Q.t / 14) % 2 ? "table" : "foldarms"), 1.2, d < 7 ? Math.atan2(P.x - p.ped.pos.x, P.z - p.ped.pos.z) : 0, function () { return p.sold || Q.table.some(waiting); });
        }
        if (!Q.shut) { Q.shut = true; for (const t of Q.tarps) yield* pull(p, t, 1); }
        yield* L.home(p, [[Q.X(78), Q.Z(-13)]]);
      },
      greet: function (p, m) {
        const sh = shortOf(Q.id), b = best(Q.id), first = !m.t.met; L.knows(p.id, "met", 1);
        const short1 = shortLine(p); if (short1) return short1;
        if (m.like <= -3) return "You again. Hands where I see them."; if (gale()) return "Nothing comes in today. Buy what there is.";
        if (sh && !Q.shut) return "We are out of " + G.GOODS[sh].name.toLowerCase() + ". I pay double.";
        if (first && b.k) return "They pay more for " + G.GOODS[b.k].name.toLowerCase() + " on " + PLACE[b.w] + ".";
        if (m.like > 3) return "There you are. What have you got?";
        return Q.shut ? null : ["What have you got?", "Prices are on the board.", "Mind the crates."][Math.floor(L.days() * 7) % 3];
      } };
  }
  // on her table, and hers to deal with (a pot she has emptied is waiting for you, not for her)
  function waiting(q) { return !!q && q !== true && !q.held && !q.back; }
  /* THE POT ON THE TABLE: she draws it over to her with its mouth to the tub,
     reaches in, has them out one at a time, behind the claws, into the water,
     and pushes what is left back across to you. */
  function* intoTub(p, it) {
    const ch = p.ped.char, T2 = Q.tub, mine = Q.stall.tz - 0.16, yours = Q.stall.tz + 0.08, w = it.spec.w / 2, V = function (x, y, z) { return new THREE.Vector3(x || 0, y || 0, z || 0); };
    const H = { bob: 0, lean: 0.24, yaw: 0, nod: 0.24, rate: 9, l: { p: V(), n: V(1, -0.1, 0), f: V(0, -0.4, 1), w: 0, how: "plant" }, r: { p: V(), n: V(1, 0.3, 0).normalize(), f: V(0, -0.5, 1), w: 0, how: "plant" } };
    const mouth = V(), over = V(T2.x, T2.y + 0.17, T2.z), from = V(); let lob = null;
    // his right is to the west of him: he faces the sea, and the tub is on that side
    const both = function () { const o = it.obj.position; H.l.p.set(o.x + w, o.y + it.spec.h * 0.45, o.z - 0.05); H.l.n.set(1, -0.1, 0); H.r.p.set(o.x - w, o.y + it.spec.h * 0.45, o.z - 0.05); H.r.n.set(-1, -0.1, 0); };
    const step = function* (secs, f) { for (let t = 0; t < secs;) { const dt = yield* one(p, 0); t = Math.min(secs, t + dt); f(ease(t / secs), dt); } };
    yield* L.walk(p, (T2.x + it.x) / 2, Q.stall.tz - 0.80, { stop: 0.12, face: 0 });
    try {
      const z0 = it.obj.position.z, y0 = it.obj.rotation.y, dy = wrap(Math.PI - y0); both(); M.hold(ch, H);
      yield* step(0.30, function (u) { H.l.w = H.r.w = u; H.lean = 0.24 + 0.18 * u; });
      yield* step(0.55, function (u) { it.obj.position.z = z0 + (mine - z0) * u; it.obj.rotation.y = y0 + dy * u; both(); H.lean = 0.42 - 0.16 * u; });
      G.settle(it); snd("cloth", it.x, it.z, 0.4); H.r.how = "grip"; H.r.n.set(1, 0.3, 0).normalize();
      while ((it.q & 7) > 0) {
        mouth.set(it.x - w + 0.04, it.y + 0.19, it.z); from.copy(H.r.p);
        yield* step(0.30, function (u) { H.r.p.lerpVectors(from, mouth, u); H.r.p.x -= 0.09 * Math.sin(Math.PI * u); H.lean = 0.26 + 0.08 * u; H.yaw = 0.10 * u; });
        yield* step(0.20, function (u) { H.r.p.x = mouth.x + 0.06 * u; });
        it.q--; it.spec.look(it); lob = G.lobster(); Q.grp.add(lob); snd("water", it.x, it.z, 0.25);
        yield* step(0.48, function (u) { H.r.p.lerpVectors(mouth, over, u); H.r.p.y += 0.16 * Math.sin(Math.PI * Math.min(1, u * 1.15)); H.yaw = 0.10 - 0.30 * u; lob.position.set(H.r.p.x, H.r.p.y - 0.045, H.r.p.z); lob.rotation.set(0.5 * Math.sin(u * 19) * (1 - u), -1.57 + 0.9 * u, 0.25 * Math.sin(u * 23)); });
        const y1 = lob.position.y; yield* step(0.12, function (u) { lob.position.y = y1 + (T2.y - y1) * u * u; });
        intoWater(T2, lob); lob = null;
      }
      // and back across to you: from here on it is yours, where it stands
      H.r.how = "plant"; from.copy(H.r.p); const x1 = it.x - w, yh = it.y + it.spec.h * 0.45, z1 = it.z - 0.05;
      yield* step(0.28, function (u) { H.r.p.lerpVectors(from, mouth.set(x1, yh, z1), u); H.r.n.set(1 - 2 * u, 0.3 - 0.4 * u, 0.2 * u).normalize(); H.yaw *= 1 - u; });
      yield* step(0.42, function (u) { it.obj.position.z = mine + (yours - mine) * u; both(); H.lean = 0.30 + 0.16 * u; });
      G.settle(it); it.back = true; it.own = "mine"; it.use = null;
      yield* step(0.3, function (u) { H.l.w = H.r.w = 1 - u; H.lean = 0.46 * (1 - u); });
    } finally { M.hold(ch, null); G.settle(it); if (lob) intoWater(T2, lob); }
  }
  // six lie side by side in it, three deep; past that the undermost goes (nobody sees that one)
  function intoWater(T2, m) {
    if (T2.in.length >= 18) { const o = T2.in.shift(); if (o.parent) o.parent.remove(o); } const k = T2.n = T2.in.length ? (T2.n | 0) + 1 : 0, n = k % 6;
    m.position.set(T2.x + (n % 3 - 1) * 0.125, T2.y + Math.min(2, k / 6 | 0) * 0.035, T2.z + (n > 2 ? 0.09 : -0.09)); m.rotation.set(0, n * 1.7 + 0.4 + (k / 6 | 0) * 0.5, 0); T2.in.push(m); snd("splash", T2.x, T2.z, 0.3); }
  function emptyTub() { for (const m of Q.tub.in) if (m.parent) m.parent.remove(m); Q.tub.in.length = 0; }
  function* pull(p, t, to) {
    yield* L.walk(p, t.st.x + 0.2, t.st.z + 0.72, { stop: 0.2, face: Math.PI }); p.ped.char.pose = "table"; snd("cloth", t.st.x, t.st.z);
    for (let k = 0; k < 1;) { k = Math.min(1, k + (yield) / 1.1); t.k = to ? ease(k) : 1 - ease(k); cover(t); L.order(p.ped, p.ped.pos.x, p.ped.pos.z, 0, 0.6, Math.PI); } p.ped.char.pose = null;
  }

  /* ---- THE BOAT THAT COMES AND GOES ------------------------------------------------
     Where they fish she is the fishermen's: out before light, home at mid
     morning with the catch. Everywhere else a freight boat is in from nine till
     one, with what that island does not make. Either way one of them hands the
     crates up onto the stone and the other carries them to the stall, and so
     can you. */
  const TRIPS = { fish: { out: 5.0, home: 10.45, net: 12.2, bar: 16.6, bed: 22 }, freight: { out: 13.4, home: 9.0, net: 11.6 } };
  let F = null, TRIP = TRIPS.fish;
  function fishes() { return !!(Q && Q.cast.skipper); }
  function away(h) { return TRIP.out < TRIP.home ? h >= TRIP.out && h < TRIP.home : h >= TRIP.out || h < TRIP.home; }
  function due(h) { return h >= TRIP.home && h < TRIP.net; }
  // no weather for a skiff (systems/weather.js has the one sky and the one wind)
  function gale() { const W = CBZ.weather; return !!(W && (W.intensity > 0.6 || W.wind > 10)); }
  function bossId() { return (fishes() ? "skipper:" : "carrier:") + Q.id; }
  function crew() { return [L.person(bossId()), L.person((fishes() ? "hand:" : "mate:") + Q.id)]; }
  // where a crate of its kind stands at the stall
  function pile(it) { return Q.stock[it.kind] || Q.bought; }
  const HULL = { key: "skiff", loa: 5.5, beam: 1.9 };
  const HOMEX = 65.6, BERTH = [72, 1.92], WAY = [[73, 2.4], [77.5, 7], [77, 17], [69, 28], [54, 34], [30, 40], [-6, 52], [-60, 98], [-190, 235], [-400, 500]];
  function makeBoat(x, z, h) {
    const m = CBZ.marineHulls.build(HULL.key); if (!m) return null; const grp = new THREE.Group(); grp.name = "isle-boat"; grp.userData.dynamic = true; grp.add(m); Q.grp.add(grp);
    return { group: grp, x: x, z: z, h: h, v: 0, yr: 0, items: [], ride: {} };
  }
  function ride(b, dt) {
    const o = CBZ.waterRideAt ? CBZ.waterRideAt(b.x, b.z, { heading: b.h, len: HULL.loa, beam: HULL.beam }, b.ride) : null, y = o && isFinite(o.y) ? o.y : CBZ.survSeaHeightAt ? CBZ.survSeaHeightAt(b.x, b.z) : Q.A.oceanY;
    const k = b.y == null ? 1 : 1 - Math.exp(-9 * dt); b.y = b.y == null ? y : b.y + (y - b.y) * k; const plane = clamp(b.v / 9, 0, 1), px = (o && o.pitch) || 0, rz = (o && o.roll) || 0;
    b.px = (b.px || 0) + (-clamp(px, -0.2, 0.2) * 0.6 - plane * 0.075 - (b.px || 0)) * k; b.rz = (b.rz || 0) + (clamp(rz, -0.2, 0.2) * 0.6 + clamp(-b.yr * b.v * 0.03, -0.2, 0.2) - (b.rz || 0)) * k;
    b.group.position.set(b.x, b.y + plane * 0.05, b.z); b.group.rotation.set(b.px, b.h, b.rz, "YXZ"); b.group.updateMatrixWorld(true);
    if (b.v > 0.8 && CBZ.waterWakeFor && near(b.x, b.z, 320)) { try { CBZ.waterWakeFor(b, dt, { x: b.x, z: b.z, speed: b.v, heading: b.h, loa: HULL.loa, beam: HULL.beam, kind: "boat" }); } catch (e) {} }
  }
  // along the points at up to v m/s; slowing into the last one
  function* sail(b, pts, v, o) {
    o = o || {}; let i = 0;
    while (i < pts.length) {
      const dt = yield, p = pts[i], dx = p[0] - b.x, dz = p[1] - b.z, d = Math.hypot(dx, dz); let left = d; for (let k = i; k < pts.length - 1; k++) left += Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]);
      if (d < (i === pts.length - 1 && o.stop !== false ? 0.9 : Math.max(2.2, b.v * 0.7))) { i++; continue; }
      const e = wrap(Math.atan2(dx, dz) - b.h), yr = clamp(e * 1.8, -1, 1) * (0.55 + Math.min(0.5, b.v * 0.12)); b.yr += (yr - b.yr) * (1 - Math.exp(-3 * dt)); b.h = wrap(b.h + b.yr * dt);
      const want = Math.min(v, o.stop === false ? v : Math.sqrt(Math.max(0.2, 1.4 * left)) + 0.35) * Math.max(0.25, Math.cos(clamp(e, -1.3, 1.3))); b.v += clamp(want - b.v, -2.6 * dt, 1.7 * dt); b.x += Math.sin(b.h) * b.v * dt; b.z += Math.cos(b.h) * b.v * dt;
    }
  }
  function* moor(b, x, z, h, secs) { const x0 = b.x, z0 = b.z, h0 = b.h, dh = wrap(h - h0); for (let t = 0; t < 1;) { t = Math.min(1, t + (yield) / secs); const u = ease(t); b.x = x0 + (x - x0) * u; b.z = z0 + (z - z0) * u; b.h = h0 + dh * u; b.v *= 0.9; b.yr = 0; } b.v = 0; }
  const world = function (p) { return [Q.X(p[0]), Q.Z(p[1])]; };
  function fleet(h) {
    TRIP = fishes() ? TRIPS.fish : TRIPS.freight; F = { state: away(h) ? "out" : "berth", b: null, it: null, land: null, go: false };
    if (F.state !== "berth") return;
    F.b = makeBoat(Q.X(BERTH[0]), Q.Z(BERTH[1]), Math.PI / 2); if (!F.b) { F.state = "lost"; return; }
    if (due(h)) { load(Math.ceil(6 * (1 - (h - TRIP.home) / (TRIP.net - TRIP.home)))); if (F.b.items.length) F.state = "unload"; }
  }
  // what is in her: the catch, or two of the things this island has to send for (never the one it is out of: that is yours to bring)
  function cargo() {
    if (fishes()) return ["fish", "fish"];
    const day = Math.floor(L.days()), sh = shortOf(Q.id), K = KINDS.filter(function (k) { return !makes(Q.id, k) && k !== sh; }), i = Math.floor(hash(day, 7, 44) * K.length) % K.length, a = K[i], b = K[(i + 1 + Math.floor(hash(day, 8, 45) * (K.length - 1))) % K.length];
    return G.GOODS[a].h > 0.4 ? [b, a] : [a, b];
  }
  // n crates on her deck, in the places a skiff has for them: two abreast and one aft of them, then a second row (drums do not go two high)
  function load(n) {
    const b = F.b, S = L.boat.slots, K = cargo();
    for (let i = 0; i < S.length && b.items.length < n; i++) {
      const s = S[i], k = K[s.x > 0.34 ? 1 : 0], h = G.GOODS[k].h; if (s.over != null && h > 0.4) continue;
      const it = G.item(k, { x: s.x, y: s.over != null ? S[s.over].y + h : s.y, z: s.z, on: b.group, own: "job", use: function () { return null; } }); it.job = true; b.items.push(it);
    }
  }
  function scuttle() { const b = F.b; F.b = null; F.it = null; F.go = false; if (!b) return; for (const p of crew()) if (p && p.held) { p.held = p.in = false; if (p.ped) L.letGone(p); } for (const it of b.items) G.remove(it); if (b.group.parent) b.group.parent.remove(b.group); }
  function seat(p, x, y, z, yaw, sit) { const q = p.ped; if (!q || !F || !F.b || !CBZ.npcLife) return; if (q._npcAttached) CBZ.npcLife.detach(q, { parent: Q.A.root }); q.moveOrder = null; q._noTurn = sit; CBZ.npcLife.attach(q, F.b.group, sit ? { x: x, y: y, z: z, yaw: yaw, cushionH: 0.30, floorBelow: 0 } : { x: x, y: y, z: z, yaw: yaw, pose: "stand", state: "idle" }); }
  function fleetTick(dt) {
    if (!F) return; const h = L.hour();
    if (F.state === "lost" && !due(h)) F.state = "out";
    if (F.state === "out" && due(h) && !gale()) arrive();
    if (F.state === "berth" && F.b && away(h)) {
      if (F.go) { F.go = false; F.state = "leaving"; F.it = goOut(0); }
      else if (!near(F.b.x, F.b.z, 150) && !gale()) { scuttle(); F.state = "out"; }                       // (nobody came down to take her out, and nobody saw that)
    }
    if (F.it) { const it = F.it, r = it.next(dt); if (r.done && F.it === it) F.it = null; }
    if (F.b) ride(F.b, dt);
  }
  function arrive() {
    const at = world(WAY[WAY.length - 1]), nx = world(WAY[WAY.length - 2]); F.b = makeBoat(at[0], at[1], Math.atan2(nx[0] - at[0], nx[1] - at[1])); F.state = "lost"; if (!F.b) return;
    ride(F.b, 0.016); let n = 0;
    crew().forEach(function (p, i) { if (!p || L.dead(p)) return; if (p.ped) L.letGone(p); if (!L.body(p, F.b.x, F.b.z, 0)) return; L.show(p); p.held = true; n++; if (i) seat(p, 0.0, 0.145, 0.10, 0, true); else seat(p, 0.10, 0.145, -1.42, 0, true); });
    if (!n) { scuttle(); return; }
    load(6); F.state = "in"; F.it = comeIn();
  }
  // somebody else's boat lying where she goes
  function taken() { const x = Q.X(BERTH[0]), z = Q.Z(BERTH[1]); for (const c of CBZ.cityCars || []) if (c && c.pos && !c.dead && Math.abs(c.pos.x - x) < 5.6 && Math.abs(c.pos.z - z) < 2.6 && CBZ.isMarineHull && CBZ.isMarineHull(c)) return true; return false; }
  function* comeIn() {
    const b = F.b; yield* sail(b, WAY.slice(3, -1).reverse().map(world), 8.5, { stop: false });
    if (taken()) {
      // she lies off with her engine turning until you have moved, and he tells you so
      yield* sail(b, [[Q.X(68), Q.Z(23)], [Q.X(67), Q.Z(15)]], 5); let t = 0, n = 0;
      while (taken() && due(L.hour())) { const dt = yield, p = crew()[0]; b.v *= Math.exp(-dt); b.yr = 0; if ((t -= dt) <= 0) { t = 11; if (p && p.ped && near(b.x, b.z, 45) && n < 4) L.say(p, n++ ? "I have crates here. Move her!" : "That is my berth!", { act: "stop", ear: 50 }); } }
      if (taken()) { F.state = "leaving"; yield* goOut(3); return; }
      yield* sail(b, [[Q.X(68.2), Q.Z(6)]], 3);
    } else yield* sail(b, [[Q.X(67), Q.Z(23)], [Q.X(66.6), Q.Z(13)], [Q.X(68.2), Q.Z(6)]], 8.5);
    yield* moor(b, Q.X(BERTH[0]), Q.Z(BERTH[1]), Math.PI / 2, 4.6); snd("thud", b.x, b.z); F.state = "unload";
  }
  function* goOut(from) { yield* sail(F.b, WAY.slice(from).map(world), 8, { stop: false }); scuttle(); F.state = "out"; }
  // over her rail and the coping, up or down (isles_moves.js); then he is the quay's, or hers
  function step(p, b, x, up, lx, lz, yaw) { return M.over(p, { boat: b.group, rail: HULL.beam / 2, deck: 0.145, gunwale: 0.64, x: x, edge: Q.Z(0.6), top: Q.top, grp: Q.grp, root: Q.A.root, up: up, lx: lx, lz: lz, yaw: yaw }); }
  function* ashore(p, x, b) { return yield* step(p, b || F.b, x, true); }
  // b: { group, x, h }: the boat of theirs, or yours when Customs goes down into her. She lies along the quay, whichever way she points
  function* aboard(p, lx, lz, sit, b) {
    b = b || F.b; const x = b.x + lz * Math.sin(b.h); yield* L.walk(p, x, Q.Z(-0.75), { stop: 0.14, face: Math.PI });
    if (!(yield* step(p, b, x, false, lx, lz, b.h))) return false;
    return yield* M.into(p, b.group, sit ? { x: lx, y: 0.145, z: lz, yaw: 0, cushionH: 0.30, floorBelow: 0 } : { x: lx, y: 0.145, z: lz, yaw: 0, pose: "stand", state: "idle" }, 0.6);
  }
  function paidHand() { const s = L.person(bossId()); L.earn(9); if (!s) return; const n = (L.knows(s.id, "carried") | 0) + 1; L.knows(s.id, "carried", n); L.like(s.id, 0.6); if (s.ped) L.say(s, n === 1 ? "Obliged. Nine a crate." : n === 6 ? "You work. I will remember it." : "Good.", { act: "thanks" }); }
  function landUse(it) { return { label: "Carry", after: function () { it.own = "job"; it.job = true; it.t0 = Q.t; it.use = function (q) { return { label: "Carry" }; }; Q.jobs.push(it); } }; }

  const LANDX = 72.2;
  // his way from the stone to a place at the stall: the bought pile is on the far side of her table, so round the front of it
  function wayTo(s) { const end = [s.x, s.z + 0.62]; return s.x > Q.X(88) ? [[Q.X(80), Q.Z(-4.4)], [Q.X(92.9), Q.Z(-4.6)], end] : [[Q.X(78), Q.Z(-5.6)], end]; }
  /* UP ON THE STONE: whatever is handed up he carries to where its kind
     stands. When there is no more room there, it goes on the ground beside. */
  function* landing(p) {
    if (p.ped._npcAttached) { yield* L.wait(p, 0.6); yield* ashore(p, Q.X(70.2)); }
    p.held = p.in = false;
    for (;;) {
      const c = F.land && !F.land.gone ? F.land : null, it = c && !c.held ? c : null;
      if (!it && !(F.b && F.b.items.length) && !(c && !c.held.player)) break;
      if (!it) { yield* L.walk(p, Q.X(LANDX - 1.5), Q.Z(-1.25), { stop: 0.3 }); yield* L.wait(p, 0.5, 0.7); continue; }
      yield* L.walk(p, it.x, Q.Z(-0.46), { stop: 0.14, face: 0 }); if (F.land !== it || it.held) continue;
      if (!(yield* L.lift(p, it, { stay: true, onGrip: function () { F.land = null; } }))) continue;
      const st = pile(it), s = st.free() || { x: Q.X(96.7 + Q.over.length * 0.7), y: Q.top, z: Q.Z(-8.5), yaw: Math.PI, i: -1 }, way = wayTo(s); if (s.i >= 0) st.items[s.i] = true;
      yield* L.path(p, way); const ok = yield* L.put(p, s); if (s.i >= 0) st.items[s.i] = null;
      if (ok) { it.job = false; it.own = "stall"; if (s.i >= 0) st.set(s.i, it); else { it.use = shelved; Q.over.push(it); } if (!fishes()) shove(Q.id, it.kind, -0.04); }
      yield* L.path(p, way.slice(0, -1).reverse().concat([[Q.X(LANDX), Q.Z(-1.6)]]));
    }
    if (F.b && !F.b.items.length) F.state = "berth";
  }
  /* DOWN IN HER: a crate off the deck, across to her rail with it, and up onto
     the stone, and the next one when that is gone. False if he was put off it. */
  function* handing(p) {
    const b = F.b;
    if (!p.ped._npcAttached && b.items.length) yield* aboard(p, 0.10, 0.12, false); else if (p.ped._npcAttached) yield* M.into(p, b.group, { x: 0.10, y: 0.145, z: 0.12, yaw: 0, pose: "stand", state: "idle" }, 0.7);
    p.held = !!p.ped._npcAttached;
    while (b.items.length) {
      if (F.land && !F.land.gone) { yield* L.wait(p, 0.3); continue; }
      const it = b.items[b.items.length - 1], at = it.obj.position, z = at.z > 0.12 ? 0.14 : 0.10; yield* M.shift(p, at.x * 0.55, z, Math.atan2(at.x * 0.45, at.z - z));
      if (!p.ped._npcAttached) return false;
      b.items.pop(); if (!(yield* L.lift(p, it, { stay: true }))) { G.remove(it); continue; }
      yield* M.shift(p, 0.62, 0.16, Math.PI / 2); const x = Q.X(LANDX), z1 = Q.Z(0.36);
      if (yield* L.put(p, { x: x, y: Q.top + 0.22, z: z1, yaw: 0 })) { F.land = it; it.own = "stall"; it.use = landUse; it.off = function () { if (F && F.land === it) F.land = null; }; snd("thud", x, z1, 0.5); }
    }
    if (p.ped._npcAttached) yield* ashore(p, Q.X(73.4)); p.held = p.in = false; return true;
  }
  function sailing(h) { return h >= TRIP.out - 0.4 && h < TRIP.out + 0.3 && F.state === "berth" && !!F.b && !gale(); }
  // both of them down into her and sat; the one at the engine goes when the other is in
  function* takeOut(p, i) {
    if (!(yield* (i ? aboard(p, 0, 0.10, true) : aboard(p, 0.10, -1.42, true)))) return;
    p.held = p.in = true; while (F.state === "berth") { const m = crew()[1]; if (!i && L.hour() >= TRIP.out && (!m || !m.ped || m.in)) F.go = true; yield; }
  }
  function* mend(p, nx) {
    const q = p.ped, z = Q.Z(-4.40); yield* L.walk(p, nx, z + 0.42, { stop: 0.15, face: Math.PI, give: true });
    if (CBZ.npcLife) { const seatG = new THREE.Group(); seatG.position.set(nx, Q.top, z); seatG.userData.dynamic = true; Q.grp.add(seatG); const N = { x: nx, y: Q.top + 1.02, z: z - 0.46, yaw: Math.PI, t: hash(nx, 1, 3) * 2, n: -1, dx: 0, dy: 0 }; p.seatG = seatG; q.char._mend = null; yield* M.into(p, seatG, { x: 0, y: 0, z: 0, yaw: Math.PI, cushionH: 0.43, floorBelow: 0 }, 0.7); if (!q._npcAttached) return; q.char._mend = N; q.char.sitPose = "isleMend";
      while (L.hour() < TRIP.bar && L.hour() >= TRIP.home) yield; q.char._mend = null; yield* M.rise(p, -0.46, Q.A.root); up(p); }
  }
  function up(p) { const q = p.ped; if (q && q.char) { q.char.sitPose = null; q.char._mend = null; } if (q && q._npcAttached) { CBZ.npcLife.detach(q, { parent: Q.A.root, state: "idle" }); M.stand(q); M.hands(q.char); } if (q) q._noTurn = false; if (p.seatG && p.seatG.parent) p.seatG.parent.remove(p.seatG); p.seatG = null; }
  function* evening(p, dx) {
    // the bench of the bar: outside its door with the harbor in front of him, then home
    const x = Q.X(9.5 + dx), z = Q.Z(-12.6); yield* L.path(p, [[x + 4, Q.Z(-6)], [x, z]]); while (L.hour() >= TRIP.bar && L.hour() < TRIP.bed) { M.drink(p.ped.char, L.root(), 9 + dx * 2); yield* L.wait(p, 3, dx * 0.5 - 0.3 + 0.25 * Math.sin(Q.t * 0.07 + dx)); }
    M.drink(p.ped.char, null); yield* L.home(p);
  }
  function crewAt(h, i) {
    if (!Q || !F || F.state === "in" || F.state === "leaving" || F.state === "out" || F.state === "lost") return null;
    if (!fishes()) return away(h) ? null : { x: Q.X(due(h) ? 70 + i * 3 : 65.4 + i * 1.5), z: Q.Z(-2.4), yaw: due(h) ? 0 : i ? -1.3 : 1.3 };
    if (h >= TRIP.out - 0.35 && h < TRIP.out) return { x: Q.X(66 + i * 1.6), z: Q.Z(-3), yaw: 0 };
    if (h >= TRIP.home && h < TRIP.net) return { x: Q.X(70 + i * 3), z: Q.Z(-2.4), yaw: 0 };
    if (h >= TRIP.net && h < TRIP.bar) return { x: Q.X(i ? 102.5 : 99.1), z: Q.Z(-3.9), yaw: Math.PI };
    if (h >= TRIP.bar && h < TRIP.bed) return { x: Q.X(9.5 + i * 1.5), z: Q.Z(-12.6), yaw: 0 };
    return null;
  }
  function skipperDef(id, who) {
    return { id: "skipper:" + id, isle: id, name: who[0], gender: who[1], job: "fisherman", outfit: "fisherman", at: function (h) { return crewAt(h, 0); }, get from() { return { x: Q.X(4), z: Q.q.z0 + 3 }; }, onUpset: function (p) { up(p); p.held = false; },
      day: function* (p, h) {
        if (F.state === "in" || F.state === "leaving") { yield; return; }
        if (sailing(h)) { yield* takeOut(p, 0); return; }
        if (F.state === "unload") yield* landing(p);
        const now = L.hour(); if (now >= TRIP.home && now < TRIP.bar) { yield* mend(p, Q.X(99.1)); return; }
        if (now >= TRIP.bar && now < TRIP.bed) { yield* evening(p, 0); return; }
        yield* L.wait(p, 2);
      },
      greet: function (p, m) {
        const S = L.state(), c = L.knows(p.id, "carried") | 0, sh = shortLine(p); if (sh) return sh;
        if (L.knows(p.id, "light")) { L.knows(p.id, "light", null); return "Somebody has been at my pots. Blue floats are mine."; }
        if (m.like <= -3) return "Keep off my fish."; if (gale()) return "Nobody goes out in this.";
        if (S.lost && S.lost.st === "home" && !L.knows(p.id, "teo")) { L.knows(p.id, "teo", 1); L.like(p.id, 3); return "You brought Teo in. Drinks are mine."; }
        if (F && F.state === "unload") return c ? "Back again? Grab a crate." : "Nine a crate, quay to stall.";
        if (id === L.HOME && S.boat.st === "hole") return S.boat.boards ? "She is coming on." : "That reef has had better boats than yours.";
        if (id === L.HOME && !L.knows(p.id, "float")) { L.knows(p.id, "float", 1); return "She floats, then."; }
        return c >= 6 ? "Sit, if you like. Water is quiet." : "Holes. Every day, holes.";
      } };
  }
  function handDef(id, who) {
    return { id: "hand:" + id, isle: id, name: who[0], gender: who[1], job: "fisherman", outfit: "coveralls", at: function (h) { return crewAt(h, 1); }, get from() { return { x: Q.X(4), z: Q.q.z0 + 3 }; }, onUpset: function (p) { up(p); p.held = false; },
      day: function* (p, h) {
        if (F.state === "in" || F.state === "leaving") { yield; return; }
        if (sailing(h)) { yield* takeOut(p, 1); return; }
        if (F.state === "unload" && F.b && !(yield* handing(p))) return;
        const now = L.hour(); if (now >= TRIP.home && now < TRIP.bar) { yield* mend(p, Q.X(102.5)); return; }
        if (now >= TRIP.bar && now < TRIP.bed) { yield* evening(p, 1.5); return; }
        yield* L.wait(p, 2);
      },
      greet: function (p, m) { if (m.like <= -3) return null; return F && F.state === "unload" ? "Mind your back." : (L.knows("skipper:" + Q.id, "carried") | 0) > 3 ? "You can have my job." : "My hands smell of this in my sleep."; } };
  }

  /* The two who bring the freight. He goes round all the islands, so he knows
     who is out of what; between the last crate and one o'clock he settles with
     the trader, and then they have a bottle by the boat. */
  function news() { for (const id in PLACE) { const k = id !== Q.id && shortOf(id); if (k) return PLACE[id] + " is out of " + G.GOODS[k].name.toLowerCase() + ". They pay double."; } return null; }
  function freightDef(id, who, i) {
    return { id: (i ? "mate:" : "carrier:") + id, isle: id, name: who[0], gender: who[1], job: i ? "deckhand" : "freight skipper", outfit: "coveralls", at: function (h) { return crewAt(h, i); }, get from() { return { x: Q.X(66), z: Q.q.z0 + 3 }; }, onUpset: function (p) { up(p); p.held = false; },
      day: function* (p, h) {
        if (F.state === "in" || F.state === "leaving") { yield; return; }
        if (sailing(h)) { yield* takeOut(p, i); return; }
        if (F.state === "unload" && F.b) {
          if (i) { if (!(yield* handing(p))) return; }
          else { yield* landing(p); const t = trader(); if (t && t.ped && minding()) { yield* L.walk(p, Q.stall.tx - 0.3, Q.stall.tz + 0.95, { stop: 0.25, face: Math.PI }); yield* L.pose(p, "table", 1.4, Math.PI); t.sold = true; yield* L.pose(p, "deal", 1.0, Math.PI); } }
        }
        yield* L.walk(p, Q.X(65.4 + i * 1.5), Q.Z(-2.4), { stop: 0.3 }); M.drink(p.ped.char, L.root(), 8 + i * 3);
        while (F.state === "berth" && !away(L.hour()) && !sailing(L.hour())) yield* L.wait(p, 1.5, (i ? -1.3 : 1.3) + 0.3 * Math.sin(Q.t * 0.08 + i * 2));
        M.drink(p.ped.char, null); yield;
      },
      greet: function (p, m) {
        const sh = shortLine(p), c = L.knows("carrier:" + id, "carried") | 0; if (sh) return sh;
        if (m.like <= -3) return "Hands off my freight.";
        if (F && F.state === "unload") return i ? "Mind your back." : c ? "Back again? Grab a crate." : "Nine a crate, boat to stall.";
        return i ? (c > 3 ? "You can have my job." : "Up, across, down. All day.") : news() || "Everybody has everything. Bad week for me.";
      } };
  }

  /* ---- AMOS ---------------------------------------------------------------------- */
  const amos = {
    id: "amos", isle: L.HOME, name: "Amos", gender: "m", job: "boatbuilder", outfit: "farmer",
    at: function (h) { const s = Q && L.site(Q.A); if (!s) return null; return h >= 6.5 && h < 20.5 ? { x: s.sawX, z: s.sawZ - 0.72, yaw: 0 } : null; }, get from() { return { x: Q.X(40), z: Q.q.z0 + 3 }; },
    onUpset: function (p) { if (p.hm && p.hm.parent) p.hm.parent.remove(p.hm); p.hm = null; L.boat.leaveCrank(p.ped); },
    day: function* (p) {
      const s = L.site(Q.A), S = L.state(), B = L.boat; const toCrank = function () { return B.model && S.boat.boards >= L.BOARDS && S.boat.st !== "held" && !B.nailing(); };
      while (L.hour() >= 6 && L.hour() < 20.5) {
        if (toCrank() || (B.job && B.job.who === p.ped)) {
          if (!B.job) L.say(p, "She will float. Stand clear.", { act: "tell" });
          const c = B.crankSpot(); yield* L.path(p, [[c.x - 1.2, c.z - 1.6], [c.x, c.z]], { v: 1.6 }); yield* L.wait(p, 0.3, 0);
          if (B.takeCrank(p.ped)) while (B.job && B.job.who === p.ped) yield* L.wait(p, 0.2, 0);
          B.leaveCrank(p.ped); yield* L.wait(p, 0.6, 0);
          if (S.boat.st === "sea") { p.met = L.days(); L.say(p, S.owed > 0 ? "There. That timber was $" + S.owed + ". Three days." : "There. Mind the reef this time.", { act: "tell" }); yield* L.wait(p, 2.4); }
          continue;
        }
        // his own work: a plank on the horses, nailed at one end and then the other
        yield* L.walk(p, s.sawX - 0.55, s.sawZ - 0.66, { stop: 0.18, face: 0 });
        if (!p.hm) { p.hm = L.hammer(); L.root().add(p.hm); }
        const ch = p.ped.char, K = ch._nail = { at: new THREE.Vector3(), n: new THREE.Vector3(0, 0.94, -0.34).normalize(), u: 0.8, m: p.hm, rest: new THREE.Vector3(), low: -0.05, lean: 0.34 }; ch.pose = "isleNail";
        for (let k = 0; k < 5 && !toCrank() && !talking(p); k++) { K.at.set(p.ped.pos.x + 0.10 + k * 0.06, s.top + 0.845, s.sawZ - 0.12); K.rest.set(p.ped.pos.x - 0.28, s.top + 0.84, s.sawZ - 0.16); for (let t = 0; t < 0.62;) { const dt = yield* one(p, 0); t += dt; const u = t / 0.62; K.u = u < 0.5 ? 0.12 + 0.88 * ease(u / 0.5) : u < 0.62 ? 1 : u < 0.8 ? 1 - Math.pow((u - 0.62) / 0.18, 2) : 0.12; if (u >= 0.8 && !K.hit) { K.hit = 1; snd("thud", p.ped.pos.x, p.ped.pos.z, 0.55); } } K.hit = 0; }
        ch._nail = null; ch.pose = null; p.hm.visible = false; M.hands(ch);
        const P = CBZ.player.pos; if (talking(p)) yield* L.wait(p, 2.6, Math.atan2(P.x - p.ped.pos.x, P.z - p.ped.pos.z)); else yield* L.pose(p, "foldarms", 2.2 + (Q.t % 2), 0.2, function () { return toCrank() || talking(p); });
      }
      if (p.hm && p.hm.parent) p.hm.parent.remove(p.hm); p.hm = null; yield* L.home(p);
    },
    greet: function (p, m) {
      const S = L.state(), b = S.boat; m.t = m.t || {};
      if (b.st === "held") return "$" + S.owed + " for the timber. Then she goes in.";
      if (b.st === "hole") { if (!m.t.met) { m.t.met = 1; p.after = function () { setTimeout(function () { if (p.ped && p.off <= 0) L.say(p, "Boards are on the rack. Nail them over it.", { act: "tell" }); }, 3400); }; return "Found you on the reef. Her side is stove in."; } return b.boards === 0 ? "Boards are on the rack. Four will do it." : b.boards < L.BOARDS ? ["", "Three more.", "Two more.", "One more."][b.boards] : null; }
      if (m.t.tow) { delete m.t.tow; return "She was drifting. Forty for the tow."; }
      if (S.owed > 0) return "That is $" + S.owed + " you owe me."; return m.like > 2 ? "She still dry?" : "Bring her back in one piece.";
    },
    verb: function (p) { const S = L.state(); if (!(S.owed > 0) || (S.boat.st === "hole" && S.boat.boards < 1)) return null; return { label: "Pay $" + S.owed, go: function () { if (!L.pay(S.owed)) { L.say(p, "Come back when you have it.", { act: "refuse" }); return; } S.owed = 0; S.due = null; L.like("amos", 2); L.say(p, "Square.", { act: "thanks" }); if (S.boat.st === "held") S.boat.st = "hole"; L.save("timber"); } }; },
  };
  function talking(p) { return near(p.ped.pos.x, p.ped.pos.z, 3.2) && (L.days() - (p.met || -9)) < 0.0045; }
  function* one(p, face) { const q = p.ped; if (!q._npcAttached) L.order(q, q.pos.x, q.pos.z, 0, 0.6, face); return yield; }

  /* ---- CUSTOMS -------------------------------------------------------------------- */
  const FINE = 120;
  function darkAboard() { const B = L.boat; if (!B.car) return []; return B.items.filter(function (i) { return i && !i.held && !i.fined && i.kind === "dark"; }); }
  function sees(q, x, z, r) { const dx = x - q.pos.x, dz = z - q.pos.z, d = Math.hypot(dx, dz); if (d > r) return false; const y = q.group.rotation.y; if (d > 2.5 && (dx * Math.sin(y) + dz * Math.cos(y)) / d < 0.25) return false; return !(CBZ.wallBetween && CBZ.wallBetween(q.pos.x, q.pos.z, x, z, q.pos.y + 1.4)); }
  function customsDef(id, who) {
    const beat = [[22, -4], [40, -3.4], [60, -3.4], [78, -4], [96, -3.2], [114, -5], [96, -12.6], [66, -13.4], [38, -13.5]];
    return { id: "customs:" + id, isle: id, name: who[0], gender: who[1], job: "customs officer", outfit: "mariner", at: function (h) { return !Q ? null : h >= 8 && h < 20 ? { x: Q.X(60), z: Q.Z(-3.6), yaw: Math.PI / 2 } : raid(id, h) ? { x: Q.X(37), z: Q.Z(-15), yaw: 0 } : null; }, get from() { return { x: Q.X(37), z: Q.Z(-17.5) }; }, walkV: 1.15,
      day: function* (p) {
        p.raid = false; if (raid(id, L.hour())) { yield* raidJetty(p); return; }
        let i = p.leg | 0;
        while (L.hour() >= 7.9 && L.hour() < 20) {
          i = p.leg = ((p.leg | 0) + 1) % beat.length; const to = [Q.X(beat[i][0]), Q.Z(beat[i][1])], w = L.walk(p, to[0], to[1], { stop: 0.5 });
          for (;;) { const r = w.next(p.now); if (r.done) break; yield; if (yield* spot(p)) break; }
          for (let t = 0; t < 3.5;) { if (yield* spot(p)) break; t += yield* one(p, i < 6 ? 0.2 : Math.PI); p.ped.char.pose = "foldarms"; } if (p.ped.char.pose === "foldarms") p.ped.char.pose = null;
        }
        yield* L.home(p, [[Q.X(37), Q.Z(-15)]]);
      },
      greet: function (p, m) { const f = L.knows(p.id, "fine") | 0; if (f) return "There is a fine on you. $" + f + "."; return m.like < -2 ? "I know your boat." : null; },
      verb: function (p) { const f = L.knows(p.id, "fine") | 0; return f ? { label: "Pay $" + f, go: function () { if (!L.pay(f)) { L.say(p, "Then find it.", { act: "refuse" }); return; } L.knows(p.id, "fine", null); L.knows(p.id, "fineAt", null); L.say(p, "Stamps cost less than I do.", { act: "tell" }); } } : null; } };
  }
  // a fine that has stood for two days: whatever is on your deck will do
  function late(p) { return !!L.knows(p.id, "fine") && L.days() - (L.knows(p.id, "fineAt") || 0) > 2; }
  function* spot(p) {
    const q = p.ped, ME = G.me(), it = G.holding(ME), P = CBZ.player.pos;
    if (it && it.kind === "rum" && !it.seen && it.own === "mine" && Math.hypot(P.x - q.pos.x, P.z - q.pos.z) < 3.4 && sees(q, P.x, P.z, 4)) { it.seen = true; L.say(p, "Stamped. Go on.", { act: "tell" }); }
    if (it && it.kind === "dark" && sees(q, P.x, P.z, 15)) { yield* stopYou(p, it); return true; }
    const L2 = late(p) && alongside(L.boat.hull()) ? L.boat.items.filter(function (i) { return i && !i.held; }) : darkAboard(), c = L.boat.car; if (L2.length && c && Math.hypot(c.pos.x - q.pos.x, c.pos.z - q.pos.z) < 7.5 && Math.abs(c.v || 0) < 1) { yield* seize(p, L2); return true; }
    // one of his cases standing about on the quay
    for (const o of G.items()) if (o.kind === "dark" && !o.held && !o.on && !o.stack && !o.taken && sees(q, o.x, o.z, 9)) { yield* carryOff(p, o); return true; }
    return false;
  }
  function* stopYou(p, it) {
    const q = p.ped, P = CBZ.player.pos; L.say(p, "You. Put that down.", { act: "stop" }); let t = 0, still = 0;
    while (t < 26) {
      const d = Math.hypot(P.x - q.pos.x, P.z - q.pos.z); if (it.gone) return; if (!(it.held && it.held.player)) break;
      if (d > 22) { L.like(p.id, -3); L.say(p, "Stop that one!", { act: "stop", ear: 60 }); if (CBZ.cityCrime) { try { CBZ.cityCrime(70, { x: P.x, z: P.z, type: "smuggling" }); } catch (e) {} } fine(p, FINE); return; }
      if (d < 2.1) { still += yield* one(p, Math.atan2(P.x - q.pos.x, P.z - q.pos.z)); if (still > 1.3) { G.drop(G.me()); break; } } else { L.order(q, P.x, P.z, 2.9, 1.5, null); t += yield; }
    }
    if (!it.gone && !(it.held && it.held.player)) { yield* L.wait(p, 0.7); fine(p, FINE); yield* carryOff(p, it); }
  }
  function fine(p, n) { if (!L.knows(p.id, "fine")) L.knows(p.id, "fineAt", +L.days().toFixed(3)); L.knows(p.id, "fine", (L.knows(p.id, "fine") | 0) + n); L.like(p.id, -1); L.say(p, "No stamp. $" + n + " fine.", { act: "tell" }); }
  // up to the wall of the customs house with it, in rows of three. It is no safer there than anywhere he is not looking. `via`: the way off whatever he is standing on
  function* lockUp(p, via) { const n = Q.seized = (Q.seized | 0) + 1; yield* L.path(p, (via || []).concat([[Q.X(38.5), Q.Z(-12)], [Q.X(36.4), Q.Z(-15.2)]])); const it = G.holding(p.ped); if (!(yield* L.put(p, { x: Q.X(35 - (n % 3) * 0.55), y: Q.top + (((n / 3) | 0) % 2) * 0.34, z: Q.Z(-15.9), yaw: Math.PI }))) return; it.locked = true; it.use = function () { return p.ped && !(p.off > 0) && Math.hypot(p.ped.pos.x - it.x, p.ped.pos.z - it.z) < 9 ? null : { label: "Take", before: function () { it.taken = it.locked = false; it.own = "mine"; it.use = null; stolen(it, p.id); return true; } }; }; }
  function* carryOff(p, it, via) {
    it.taken = true; it.use = function () { return null; }; if (it.off) { const f = it.off; it.off = null; f(it); }
    if (!(yield* L.lift(p, it))) { it.taken = false; it.use = null; return; } it.own = "seized"; it.fined = true; yield* lockUp(p, via);
  }
  // your boat, if she lies along the stone near enough to step down into
  function alongside(h) { if (!h) return null; const yaw = M.yaw(h), e = h.matrixWorld.elements; return Math.abs(Math.abs(yaw) - Math.PI / 2) < 0.28 && e[14] > Q.Z(1.35) && e[14] < Q.Z(2.35) && e[12] > Q.X(4) && e[12] < Q.X(150) ? { group: h, x: e[12], h: yaw, side: yaw > 0 ? 1 : -1 } : null; }
  /* HE GOES THROUGH YOUR BOAT. What has no stamp comes out of her, and there is
     a fine on each; or, when you owe him from before, whatever there is until
     it is paid. Down into her, three at a time up onto the stone, and off to
     his wall with them. Where he cannot get down to her he counts, and writes. */
  function* seize(p, L2) {
    const q = p.ped, c = L.boat.car, B = L.boat, owing = late(p), up1 = []; let n = 0, sum = 0;
    yield* L.walk(p, clamp(c.pos.x, Q.X(4), Q.X(150)), Math.min(Q.Z(-0.75), c.pos.z - 1), { stop: 0.6, face: Math.atan2(c.pos.x - q.pos.x, c.pos.z - q.pos.z) });
    L.say(p, owing ? "Two days. I will take it in crates." : "Whose boat is this?", { act: owing ? "tell" : "ask" }); yield* L.wait(p, 1.8);
    const b = alongside(B.hull()); if (!b || B.car !== c || CBZ.player._vehicle === c) { for (const it of L2) if (!it.gone && !it.fined && it.kind === "dark" && it.on) { it.fined = true; n++; } if (n) fine(p, FINE * n); return; }
    try {
      if (!(yield* aboard(p, 0.10 * b.side, 0.12, false, b))) return;
      // (what stands on another comes off it first)
      for (const it of L2.slice().sort(function (a, d) { return d.slot - a.slot; })) {
        if (it.gone || it.held || it.on !== b.group || up1.length >= 3 || !alongside(b.group)) continue;
        const i = it.slot, use = it.use, at = it.obj.position, z = at.z > 0.12 ? 0.14 : 0.10; it.taken = true; it.use = function () { return null; };
        yield* M.shift(p, at.x * 0.55, z, Math.atan2(at.x * 0.45, at.z - z)); if (!p.ped._npcAttached) return;
        if (!(yield* L.lift(p, it, { stay: true }))) { it.taken = false; it.use = use; continue; }
        B.items[i] = null; B.stackDeck(); B.keepDeck(); it.own = "seized"; n++; sum += it.kind === "dark" ? 0 : price(Q.id, it.kind) || POT;
        yield* M.shift(p, 0.62 * b.side, 0.16, b.side * Math.PI / 2); const x = p.ped.pos.x + [0, 0.64, -0.64][up1.length]; up1.push(it); yield* L.put(p, { x: x, y: Q.top + 0.22, z: Q.Z(0.36), yaw: 0 }); snd("thud", x, Q.Z(0.36), 0.5);
        if (owing && sum >= (L.knows(p.id, "fine") | 0)) break;
      }
      if (p.ped._npcAttached) yield* ashore(p, p.ped.pos.x + 1.3, b);
      if (n) { L.save("customs"); if (owing) settleUp(p, sum); else fine(p, FINE * n); yield* L.wait(p, 1.4); }
      for (const it of up1) { if (it.gone || it.held) continue; yield* L.walk(p, it.x, Q.Z(-0.46), { stop: 0.14, face: 0 }); if (yield* L.lift(p, it, { stay: true })) yield* lockUp(p); }
    } finally { for (const it of up1) if (!it.gone && !it.locked) { it.taken = false; it.use = null; } }          // (put off it, he leaves them where they are)
  }
  // what the crates he took were worth, off what you owe him
  function settleUp(p, sum) { const left = Math.max(0, (L.knows(p.id, "fine") | 0) - sum); L.knows(p.id, "fine", left || null); L.knows(p.id, "fineAt", left ? +L.days().toFixed(3) : null); L.say(p, left ? "That leaves $" + left + "." : "That settles it.", { act: "tell" }); }
  /* WORD GETS ROUND. Every case that changes hands on the jetty is heard of,
     and after four of them he comes down there himself one night. Whoever is
     standing there sees him leave his door, if he is quick; the cases are not. */
  function heardOf() { const k = "customs:" + Q.id; L.knows(k, "heard", (L.knows(k, "heard") | 0) + 1); }
  function raid(id, h) { return !!(Q && Q.jetty && Q.id === id && h >= 22.4 && h < 23.8 && (L.knows("customs:" + id, "heard") | 0) >= 4); }
  function* raidJetty(p) {
    const J = Q.jetty, q = p.ped, off = [[J.x, J.z0 - 2]], w = L.path(p, [[J.x + 5, Q.Z(-7)], [J.x, J.z0 - 2], [J.x, J.z - 1.6]], { v: 2.4, stop: 0.6 }); L.knows(p.id, "heard", null); L.save("raid"); p.raid = true;
    for (;;) { const r = w.next(p.now); if (r.done) break; yield; const it = G.holding(G.me()), P = CBZ.player.pos; if (it && it.kind === "dark" && sees(q, P.x, P.z, 18)) { yield* stopYou(p, it); break; } }
    for (let k = 0; k < 4; k++) { const it = Q.night && Q.night.pile.top(); if (!it) break; if (!k) L.say(p, "Whose are these?", { act: "ask" }); else yield* L.path(p, [[J.x, J.z0 - 2], [J.x, J.z - 0.4]]); yield* carryOff(p, it, off); }
    p.raid = false; yield* L.home(p, [[Q.X(37), Q.Z(-15)]]);
  }

  /* ---- AFTER DARK, THE WEST JETTY ---------------------------------------------------- */
  function nightDef(id, who) {
    const buys = !!DARK[id];
    return { id: "night:" + id, isle: id, name: who[0], gender: who[1], job: "night hand", outfit: "hoodie", at: function (h) { return Q && Q.jetty && (h >= 21.5 || h < 3.6) && L.knows("night:" + id, "hid") !== Math.floor(L.days()) ? { x: Q.jetty.x, z: Q.jetty.z, yaw: Math.PI } : null; }, get from() { return { x: Q.X(13), z: Q.Z(-14) }; },
      wake: function (p) { if (Q.night) Q.night.pile.clear(); Q.night = { p: p, buys: buys, pile: new Stack({ kind: "dark", x: Q.jetty.x, y: Q.jetty.y, z: Q.jetty.z + 0.95, cols: 2, high: 2, use: function (it) { if (!p.ped || p.ped.dead || L.knows(p.id, "hid") === Math.floor(L.days())) return { label: "Take", before: function () { it.own = "mine"; it.use = null; L.like(p.id, -2); return true; } }; return buys ? null : { label: "Buy $" + DARK.buy, before: function () { if (!L.pay(DARK.buy)) { L.say(p, "Cash.", { act: "refuse" }); return false; } it.own = "mine"; it.use = null; L.like(p.id, 0.5); heardOf(); return true; } }; } }) }; if (!buys) Q.night.pile.fill(4, "night"); },
      day: function* (p) {
        let ran = false; const J = Q.jetty, q = p.ped, cu = function () { const c = L.person("customs:" + id); return !!(c && c.raid && c.ped && Math.hypot(c.ped.pos.x - q.pos.x, c.ped.pos.z - q.pos.z) < 40); };
        yield* L.path(p, [[J.x, J.z0 - 2], [J.x, J.z]], { stop: 0.3 });
        while (L.hour() >= 21.3 || L.hour() < 3.6) {
          if (cu()) { L.knows(p.id, "hid", Math.floor(L.days())); q.char.pose = null; L.say(p, "Customs! You never saw me.", { act: "tell" }); yield* L.wait(p, 0.35, 0.2); ran = true; yield* L.path(p, [[J.x, J.z0 - 2], [Q.X(13), Q.Z(-14)]], { v: 4.4, stop: 0.7 }); break; }
          const P = CBZ.player.pos, d = Math.hypot(P.x - q.pos.x, P.z - q.pos.z); yield* L.pose(p, d < 6 ? null : "foldarms", 1.4, d < 14 ? Math.atan2(P.x - q.pos.x, P.z - q.pos.z) : Math.PI + Math.sin(Q.t * 0.2) * 1.2, cu);
        }
        yield* L.home(p, ran ? null : [[J.x, J.z0 - 2]]);
      },
      greet: function (p, m) { if (m.like < -2) return "Not you."; if ((L.knows("customs:" + id, "heard") | 0) >= 3) return "Customs has been asking. Be quick."; if (buys) return m.like > 2 ? "Same price." : "I buy rum. The kind with no stamp."; return m.t.met ? "Not where Customs can see it." : (L.knows(p.id, "met", 1), "No stamp on these. They pay for that on Palm Cay."); } };
  }

  /* ---- THE KEEPER OF THE LIGHT ------------------------------------------------------------ */
  const DUSK = 17.7, DAWN = 6.2;
  function keeperDef(id, who) {
    return { id: "keeper:" + id, isle: id, name: who[0], gender: who[1], job: "lighthouse keeper", outfit: "mariner", at: function (h) { return Q && Q.light && h >= DAWN && h < DUSK + 0.6 && !Q.light.lit ? { x: Q.light.chair.x, z: Q.light.chair.z - 0.5, yaw: Math.PI } : null; }, from: null, onUpset: up,
      day: function* (p) {
        const c = Q.light.chair, q = p.ped; Q.light.lit = false;
        const G2 = new THREE.Group(); G2.position.set(c.x, Q.light.cy, c.z - 0.02); Q.grp.add(G2); p.seatG = G2; yield* M.into(p, G2, { x: 0, y: 0, z: 0, yaw: Math.PI, cushionH: 0.46, floorBelow: 0 }, 0.7);
        while (L.hour() >= DAWN && L.hour() < DUSK && !gale()) yield; yield* M.rise(p, 0.5, Q.A.root); up(p); q.controlled = true;
        // up out of the chair, round to the door, in; the lamp is lit from inside
        const f = Q.light.face, dx = Q.light.x + Math.sin(f) * 2.3, dz = Q.light.z + Math.cos(f) * 2.3; yield* L.walk(p, dx, dz, { stop: 0.35, face: f + Math.PI, v: 0.95 }); door(true); yield* L.wait(p, 0.8, f + Math.PI);
        q._occupyY = 1; const s = q.pos.clone(); for (let t = 0; t < 1;) { t = Math.min(1, t + (yield) / 1.6); q.moveOrder = null; q.pos.set(s.x + (Q.light.x - s.x) * t, s.y + 0.8 * Math.min(1, t * 2), s.z + (Q.light.z - s.z) * t); q.group.rotation.y = f + Math.PI; if (q.char) q.char.pose = null; } q._occupyY = 0; door(false); Q.light.lit = true; Q.light.wait = 9; L.letGone(p); yield;
      },
      greet: function (p, m) { const S = L.state(); if (S.lost && (S.lost.st === "out" || S.lost.st === "tow") && id === L.HOME) { p.after = function () { point(p, S.lost); }; return "There is a boat drifting. " + where(S.lost) + "."; } if (m.like < -2) return null; return m.t.met ? ["Wind is off the land.", "I light it. They come home.", "Forty years of this."][Math.floor(L.days() * 5) % 3] : (L.knows(p.id, "met", 1), "I saw you hit that reef. I had the lamp lit, too."); } };
  }
  function door(open) { const Lt = Q.light; if (!Lt.leaf) { const f = Lt.face, r = 1.60, g2 = new THREE.Group(), m = new THREE.Mesh(G.merge([G.box(0.90, 2.06, 0.05, 0x24404a, 0.45, 0, 0), G.ball(0.04, 0xb8a060, 0.80, -0.05, 0.05)]), G.material()); m.geometry._shared = false; g2.add(m); g2.position.set(Lt.x + Math.sin(f) * (r + 0.07) - Math.cos(f) * 0.45, Lt.y + 1.85, Lt.z + Math.cos(f) * (r + 0.07) + Math.sin(f) * 0.45); g2.rotation.y = f; g2.userData.dynamic = true; Q.grp.add(g2); Lt.leaf = g2; Lt.open = 0; } Lt.want = open ? 1 : 0; snd("door_open", Lt.x, Lt.z); }
  function lampTick(dt) {
    const Lt = Q.light; if (!Lt) return; const h = L.hour(), K = L.person("keeper:" + Q.id), dead = !!K && L.dead(K);
    if (Lt.leaf) { const d = Lt.want - Lt.open; if (d) { Lt.open = clamp(Lt.open + Math.sign(d) * dt * 1.6, 0, 1); Lt.leaf.rotation.y = Lt.face - 1.75 * ease(Lt.open); } }
    if (h >= DAWN && h < DUSK && !gale()) Lt.lit = false;
    // his lamp: dark until he has climbed to it, and all night if there is nobody to
    const night = h >= DUSK || h < DAWN, H = L.harbour(Q.A); if (Lt.wait > 0) Lt.wait -= dt;
    if (H && H.lamp) H.lamp.out = night && (dead || Lt.wait > 0 || !!(K && K.ped && !(K.off > 0)));
  }

  /* ---- THE BOAT THAT DID NOT COME HOME ------------------------------------------------------ */
  let T = null;
  function bearing(l) { const Lt = Q.light || { x: Q.X(68), z: Q.Z(54) }; return Math.atan2(l.x - Lt.x, l.z - Lt.z); }
  function where(l) { const a = bearing(l); return a < -0.95 ? "West of the light, a long way" : a < -0.35 ? "Southwest of the light" : a < 0.35 ? "Straight out past the light" : a < 0.95 ? "Southeast of the light" : "East of the light, a long way"; }
  function point(p, l) { const a = Math.atan2(l.x - p.ped.pos.x, l.z - p.ped.pos.z); p.pt = { a: a, t: 3.2 }; }
  const pointing = function (p, dt) { if (!p.pt) return; const q = p.ped; if (!q) { p.pt = null; return; } p.pt.t -= dt; if (!q._npcAttached) { L.order(q, q.pos.x, q.pos.z, 0, 0.6, p.pt.a); q.char.pose = "islePoint"; } if (p.pt.t <= 0) { p.pt = null; if (q.char.pose === "islePoint") q.char.pose = null; } };
  function lostStart(S) {
    const n = Math.floor(L.days()), a = (hash(n, 5, 31) - 0.5) * 2.3, r = 520 + 330 * hash(n, 6, 32), cx = Q.X(68), cz = Q.Z(54); S.lost = { st: "out", day: L.days(), x: +(cx + Math.sin(a) * r).toFixed(1), z: +(cz + Math.cos(a) * r).toFixed(1) }; L.save("lost");
  }
  function lostTick(dt) {
    const S = L.state(), h = L.hour(); if (Q.id !== L.HOME) return;
    if ((!S.lost || S.lost.st === "home") && S.boat.st === "sea" && h > 7 && h < 13 && L.days() - (S.lost ? S.lost.day : -9) > (!S.lost ? 0 : S.blew > S.lost.day && L.days() - S.blew < 1.2 ? 0.6 : 3) && !gale() && S.trips >= 1 && !(T && T.b)) lostStart(S);
    const l = S.lost; if (!l || l.st === "home" && !T) return;
    if (l.st !== "home" && !T && near(l.x, l.z, 480)) { const b = makeBoat(l.x, l.z, hash(l.x, 1, 2) * 6); if (!b) return; ride(b, 0.016); T = { b: b, rope: null, on: null, it: null }; const p = L.person("teo"); p.held = true; if (L.body(p, l.x, l.z, 0)) L.show(p), CBZ.npcLife.attach(p.ped, b.group, { x: 0.05, y: 0.145, z: 0.75, yaw: 0, pose: "stand", state: "idle" }); }
    if (!T) return; const b = T.b, p = L.person("teo"), P = CBZ.player, V = P && P._vehicle && CBZ.isMarineHull && CBZ.isMarineHull(P._vehicle) ? P._vehicle : null;
    if (T.it) { const r = T.it.next(dt); if (r.done) T.it = null; }
    else if (T.on) {
      const V2 = T.on; if (V2.dead || CBZ.cityCars.indexOf(V2) < 0) { T.on = null; } else {
        const hh = V2.heading || 0, loa = (V2._hullSpec && V2._hullSpec.loa) || 5.5, sx = V2.pos.x - Math.sin(hh) * loa / 2, sz = V2.pos.z - Math.cos(hh) * loa / 2, dx = sx - b.x, dz = sz - b.z, d = Math.hypot(dx, dz), len = 8.5; if (d > len) { const k = d - len; b.x += dx / d * k; b.z += dz / d * k; b.v = Math.min(12, k / Math.max(dt, 0.004)); b.h = wrap(b.h + wrap(Math.atan2(dx, dz) - b.h) * (1 - Math.exp(-2.4 * dt))); } else b.v *= 0.96;
        rope(b, sx, (V2.group ? V2.group.position.y : b.y) + 0.5, sz, d, len);
        if (Math.hypot(b.x - Q.X(67), b.z - Q.Z(14)) < 34 && Math.abs(V2.v || 0) < 3.2) { T.on = null; if (T.rope) T.rope.visible = false; L.say(p, "I have her from here. Let go.", { act: "tell" }); T.it = homeward(b, p, l); }
      }
    } else {
      b.h += Math.sin((CBZ.now || 0) / 5200) * 0.0016; b.v = 0; const d = Math.hypot(P.pos.x - b.x, P.pos.z - b.z); if (p.ped && p.ped._npcAttached && !p.ped.dead) { const ch = p.ped.char; if (d < 260 && d > 10) ch.pose = "isleWave"; else if (ch.pose === "isleWave") ch.pose = null; const a = p.ped._npcAttached.anchor; a.yaw = wrap(Math.atan2(P.pos.x - b.x, P.pos.z - b.z) - b.h); if (d < 90 && !T.hail) { T.hail = 1; L.say(p, "Here! Over here!", { ear: 110, act: "greet" }); } if (V && d < 11 && Math.abs(V.v || 0) < 3.4) { T.on = V; l.st = "tow"; L.say(p, "Engine is dead. Take my line!", { act: "tell", ear: 30 }); L.sfx("whoosh"); } }
    }
    ride(b, dt); l.x = +b.x.toFixed(1); l.z = +b.z.toFixed(1);
    const off = function (r) { return !near(b.x, b.z, r) && (!b.group.parent || !CBZ.unseen || CBZ.unseenAge(T, b.group)); };
    if (l.st === "home" && !T.it && off(120)) { b.group.parent && b.group.parent.remove(b.group); T = null; }
    else if (l.st !== "home" && !T.on && !T.it && off(700)) { if (p.ped) L.letGone(p); p.held = false; b.group.parent && b.group.parent.remove(b.group); T = null; }
  }
  const _ra = new THREE.Vector3(), _rb = new THREE.Vector3();
  function rope(b, x, y, z, d, len) {
    if (!T.rope) { const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(17 * 3), 3)); T.rope = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xd8c79a })); T.rope.frustumCulled = false; Q.grp.add(T.rope); }
    T.rope.visible = true; _ra.set(0, 0.68, 2.6).applyMatrix4(b.group.matrixWorld); _rb.set(x, y, z); const p = T.rope.geometry.attributes.position, sag = clamp((len + 1 - d) * 0.30, 0.10, 1.1); for (let i = 0; i <= 16; i++) { const u = i / 16; p.setXYZ(i, _ra.x + (_rb.x - _ra.x) * u, Math.max(_ra.y + (_rb.y - _ra.y) * u - sag * 4 * u * (1 - u), b.y - 0.06), _ra.z + (_rb.z - _ra.z) * u); } p.needsUpdate = true;
  }
  function* homeward(b, p, l) {
    yield* sail(b, [[Q.X(67), Q.Z(20)], [Q.X(67), Q.Z(9)], [Q.X(66.2), Q.Z(4.6)]], 2.2); yield* moor(b, Q.X(HOMEX), Q.Z(BERTH[1]), Math.PI / 2, 5); l.st = "home"; l.day = L.days(); const q = p.ped; if (!q) return;
    yield* ashore(p, Q.X(HOMEX - 0.8), b); p.held = false; p.home = true; const r = L.person("rosa"); L.like("rosa", 6); L.like("keeper:" + Q.id, 2); if (r) r.glad = true; L.save("lost home");
  }
  const rosa = { id: "rosa", isle: L.HOME, name: "Rosa", gender: "f", job: "net maker", outfit: null, at: function (h) { const l = L.state().lost; return Q && l && (l.st !== "home" || this.glad) && h > 6 && h < 21 ? { x: Q.X(66.6), z: Q.Z(-1.8), yaw: 0 } : null; }, get from() { return { x: Q.X(66), z: Q.q.z0 + 3 }; },
    day: function* (p) {
      while (!p.glad) { const l = L.state().lost; if (!l || (l.st === "home" && !(T && T.it))) { yield* L.home(p); return; } if (p.pt) { yield; continue; } yield* L.walk(p, Q.X(66.6) + Math.sin(Q.t * 0.05) * 2.2, Q.Z(-1.8), { stop: 0.4 }); yield* L.pose(p, "foldarms", 4, bearing(l), function () { return p.glad || p.pt; }); }
      const t = L.person("teo"); if (t && t.ped) { yield* L.walk(p, t.ped.pos.x + 0.55, t.ped.pos.z - 0.35, { v: 3.0, stop: 0.45 }); L.say(p, "Teo!", { act: "greet", to: t.ped }); yield* L.wait(p, 3.2, Math.atan2(t.ped.pos.x - p.ped.pos.x, t.ped.pos.z - p.ped.pos.z)); }
      for (let k = 0; k < 40 && CBZ.player && (CBZ.player.driving || !near(p.ped.pos.x, p.ped.pos.z, 30)); k++) yield* L.wait(p, 1);
      const P = CBZ.player.pos; if (near(p.ped.pos.x, p.ped.pos.z, 34)) { yield* L.walk(p, P.x + 0.9, P.z - 0.6, { v: 1.9, stop: 0.9 }); yield* L.wait(p, 0.3, Math.atan2(P.x - p.ped.pos.x, P.z - p.ped.pos.z)); if (near(p.ped.pos.x, p.ped.pos.z, 3)) { yield* L.pose(p, "deal", 0.9); L.earn(220); L.say(p, "All we have in the house. Take it.", { act: "thanks" }); yield* L.wait(p, 3); } }
      p.glad = false; L.knows("rosa", "teo", 1); yield* L.home(p);
    },
    greet: function (p) { const l = L.state().lost; if (!l || p.glad || l.st === "home") return null; p.after = function () { point(p, l); }; return "My brother is still out there. " + where(l) + "."; } };
  const teo = { id: "teo", isle: L.HOME, name: "Teo", gender: "m", job: "fisherman", outfit: "coveralls", at: function () { return null; }, get from() { return { x: Q.X(66), z: Q.q.z0 + 3 }; }, day: function* (p) { if (p.ped._npcAttached || !p.home) { yield; return; } yield* L.wait(p, 6); yield* L.home(p); p.home = false; }, greet: function (p) { return p.home ? "Two nights. I counted every star." : null; } };

  /* ---- EVERYBODY IN HIS PLACE ------------------------------------------------------------------ */
  for (const id in CAST) { const c = CAST[id]; L.folk(traderDef(id, c.trader)); L.folk(customsDef(id, c.customs)); L.folk(keeperDef(id, c.keeper)); L.folk(nightDef(id, c.night)); if (c.skipper) { L.folk(skipperDef(id, c.skipper)); L.folk(handDef(id, c.hand)); } else { L.folk(freightDef(id, c.carrier, 0)); L.folk(freightDef(id, c.mate, 1)); } }
  L.folk(amos); L.folk(rosa); L.folk(teo);

  function jobsTick() {
    // a crate you said you would carry, carried off somewhere else
    for (let i = Q.jobs.length - 1; i >= 0; i--) { const it = Q.jobs[i]; if (it.gone || it.own === "stall") { Q.jobs.splice(i, 1); continue; } G.settle(it); const far = it.on || Math.hypot(it.x - Q.X(78), it.z - Q.Z(-5)) > 46; if (far) { Q.jobs.splice(i, 1); it.job = false; it.own = "mine"; it.use = it.on ? it.use : null; stolen(it, bossId()); } else if (it.own === "job-left") it.own = "job"; }
  }
  // what is left of the fish goes, and enough of it is kept to open with; what she makes she makes more of; what she bought has gone up into the town
  function restock() {
    for (const k in Q.stock) { const st = Q.stock[k], n = k === "fish" || k === "pot" ? 3 : 5; while (st.count() > n) { const it = st.top(); if (!it) break; if (it.off) { const f = it.off; it.off = null; f(it); } G.remove(it); } while (st.count() < n && st.free()) st.fill(1); }
    Q.bought.clear(); for (const it of Q.over) if (!it.held && it.own === "stall") G.remove(it); Q.over.length = 0; emptyTub(); for (const t of Q.tarps) cover(t);
  }
  let slow = 0;
  const unwatched = function (q, r) { return !near(q.x, q.z, r) && (!CBZ.unseen || CBZ.unseen({ x: q.x, y: Q.stall.ty - 0.8, z: q.z, r: 4, h: 2.4 })); };
  CBZ.onUpdate(46.73, function (dt) {
    if (!Q || !L.arena() || L.arena() !== Q.A || g.state !== "playing") return;
    dt = Math.min(dt || 0, 0.1); Q.t += dt;
    fleetTick(dt); lostTick(dt); lampTick(dt);
    for (const id of ["rosa", "keeper:" + Q.id]) { const p = L.person(id); if (p && p.pt) pointing(p, dt); }
    if ((slow -= dt) > 0) return; slow = 0.8;
    if (gale()) L.state().blew = +L.days().toFixed(2);                       // (the morning after it is when somebody has not come home)
    if (Q.board && near(Q.board.position.x, Q.board.position.z, 40)) write(); jobsTick();
    // overnight, under the tarps or while you are away from it, the stall is stocked and cleared
    const d = Math.floor(L.days()); if (marketDay !== d && (unwatched(Q.stall, 40) || (Q.shut && Q.tarps.every(function (t) { return t.k > 0.98; })))) { marketDay = d; restock(); }
    // nobody came to lift the tarp or draw it
    const h = L.hour(), open = h >= OPEN[0] && h < OPEN[1]; if (Q.shut === open && unwatched(Q.stall, 60)) { Q.shut = !open; for (const t of Q.tarps) { t.k = open ? 0 : 1; cover(t); } }
    if (Q.night && !Q.night.p.ped && unwatched(Q.jetty, 60)) { Q.night.pile.clear(); Q.night = null; }
  });
  function gone() {
    if (!Q) return; if (Q.cols.length && CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(Q.cols); for (const p of L.persons()) { p.held = p.in = p.raid = false; if (p.hm && p.hm.parent) p.hm.parent.remove(p.hm); p.hm = null; p.seatG = null; p.pt = null; }
    if (Q.grp.parent) Q.grp.parent.remove(Q.grp); Q.grp.traverse(function (o) { if (o.geometry && !o.geometry._shared && !(o.parent && /^isle-boat/.test(o.parent.name || "")) && /^isle|^$/.test(o.name || "") && o.isMesh && o.material === G.material()) o.geometry.dispose(); }); if (Q.board) { Q.board.userData.tex.dispose(); Q.board.material.dispose(); }
    Q = null; F = null; T = null;
  }
  L.onIsle(place, gone);

  CBZ.islesHarbor = { price: price, short: shortOf, where: function () { return Q; }, boat: function () { return F; }, lost: function () { return T; }, WORTH: WORTH, MAKES: MAKES, get TRIP() { return TRIP; } };
})();
