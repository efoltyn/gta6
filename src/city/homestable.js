/* ============================================================
   city/homestable.js: CBZ.homeStable, A STABLE AT YOUR OWN HOUSE.

   Asked for at the lot's address post like every other works order
   (CBZ.cityPlots.addPanelSection). It is a row of box stalls under one roof,
   as long as there is room for on that lot, looking onto a railed paddock:

     1  a lean-to       2 horses   $8,500    rough boards, a tin roof
     2  a stable        3 or 4     $64,000   gable roof, a tack room
     3  a show stable   5 to 8     $380,000  stone foot, cupola, brass, lanterns

   Your horses stand in it with their heads out over the half doors; what tack
   you own hangs in the tack room. Some grand houses have one already, with
   horses of their people in it until the house is yours.

     CBZ.homeStable.fit(lot, level)     where it would stand, or null
     CBZ.homeStable.build(lot, level) / .remove(lot)      no money asked
     CBZ.homeStable.all()               those standing now
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, S = CBZ && CBZ.stable, O = CBZ && CBZ.outfitter;
  if (!S || !O || !THREE) return;
  const g = CBZ.game, PI = Math.PI, K = O.kit, hash = K.hash, PHONE = CBZ.deviceClass === "phone", usd = O.usd, note = (s, t) => { if (CBZ.city && CBZ.city.note) CBZ.city.note(s, t || 2.6); };
  const KINDS = [null,
    { name: "Lean-to", min: 2, max: 2, tack: 0, cost: 8500 },
    { name: "Stable", min: 3, max: 4, tack: 2.9, cost: 64000 },
    { name: "Show stable", min: 5, max: 8, tack: 3.4, cost: 380000 }];
  const W = 3.6, D = 4.1, PORCH = 1.4, FRONT = 2.4;                          // a stall, the roof before it, the least ground in front of that
  // houses that were bought with a stable on them, and how good a one
  const HAVE = { "The Overlook": 3, "Copper Falls": 2, "Villa Solana": 2, "Linden Hall": 2, "Slate House": 2, "Meadow House": 3, "Dawn Palace": 3, "Maple Farm": 1, "Dry Creek": 2, "Sail House": 1 };
  const LOTS = new Map();                                                    // place id -> what stands there
  const keyOf = (lot) => "home:" + Math.round(lot.cx) + "," + Math.round(lot.cz), nameOf = (lot) => (lot.building && lot.building.name) || lot.name || lot.label || "Home";
  const own = (lot) => !!(CBZ.cityOwnsLot && CBZ.cityOwnsLot(lot)), plotOf = (lot) => (CBZ.cityPlots && CBZ.cityPlots.ofLot ? CBZ.cityPlots.ofLot(lot) : null);
  function levelOf(lot) { const p = plotOf(lot), d = p && p.data ? p.data.stable : null; return d != null ? d | 0 : HAVE[nameOf(lot)] || 0; }

  /* ---- WHERE THERE IS ROOM. Nothing solid, no water, no road, level; the back to the edge of the lot; as
     much ground before it as there is. A bed, a hedge or a garden table goes to make way (weed()), but
     rather not. ------------------------------------------------------------------------------- */
  function ground(lot) {
    const w = (lot.w || 30) / 2, d = (lot.d || 30) / 2, F = CBZ.frontier, open = CBZ.FRONTIER && F && F.roadGap && lot.outskirtsId ? 20 : 0, R = { x0: lot.cx - w - open + .7, x1: lot.cx + w + open - .7, z0: lot.cz - d - open + .7, z1: lot.cz + d + open - .7 };
    const B = [], push = (x0, x1, z0, z1, soft) => { if (x1 > R.x0 && x0 < R.x1 && z1 > R.z0 && z0 < R.z1) B.push([x0, x1, z0, z1, soft]); }, mine = LOTS.get(keyOf(lot)), skip = new Set(mine ? mine.F.cols : []);
    for (const c of CBZ.colliders || []) if (!skip.has(c) && c.maxX - c.minX < 300 && c.maxZ - c.minZ < 300 && !(c.y0 > 4)) push(c.minX, c.maxX, c.minZ, c.maxZ, SOFT[c.dressing] ? 1 : 0);
    const b = lot.building; if (b && b.w && b.d) push((b.ox || lot.cx) - b.w / 2 - .9, (b.ox || lot.cx) + b.w / 2 + .9, (b.oz || lot.cz) - b.d / 2 - .9, (b.oz || lot.cz) + b.d / 2 + .9);
    if (CBZ.cityPools && CBZ.cityPools.all) for (const p of CBZ.cityPools.all()) { p.mesh.getWorldPosition(_v); push(_v.x - p.a - .5, _v.x + p.a + .5, _v.z - p.b - .5, _v.z + p.b + .5, p); }
    const front = CBZ.cityLotFront ? CBZ.cityLotFront(lot) : null; if (front) { const nx = front.ox || 0, nz = front.oz || 0; push(Math.min(front.x, front.x + nx * 40) - 2, Math.max(front.x, front.x + nx * 40) + 2, Math.min(front.z, front.z + nz * 40) - 2, Math.max(front.z, front.z + nz * 40) + 2); }
    const y0 = CBZ.floorAt ? CBZ.floorAt(lot.cx + w - 1, lot.cz + d - 1) || 0 : 0, y = isFinite(y0) && Math.abs(y0) < 60 ? y0 : 0;
    // (hedges, beds, a pool: one mesh for all that a house's garden has in it)
    const Y = garden(lot, true); if (Y) { const at = new Set(); for (let i = 0; i < Y.P.count; i++) { Y.at(i); const low = _v.y < y - .3; if (!low && _v.y < y + .22) continue; const X = Math.round(_v.x), Z = Math.round(_v.z), k = (X * 4096 + Z) * 2 + (low ? 1 : 0); if (!at.has(k)) { at.add(k); push(X - .5, X + .5, Z - .5, Z + .5, low ? 0 : 1); } } }
    const bad = new Map(), dry = (x, z) => { const k = Math.round(x) * 8192 + Math.round(z); let v = bad.get(k); if (v == null) { const h = CBZ.floorAt ? CBZ.floorAt(x, z) || 0 : 0; v = Math.abs(h - y) > .3 || (CBZ.cityWaterAt && CBZ.cityWaterAt(x, z)) || (open && F.roadGap(x, z) < 5) ? 0 : 1; bad.set(k, v); } return v; };
    return { R, y, free(x0, x1, z0, z1) { if (x0 < R.x0 || x1 > R.x1 || z0 < R.z0 || z1 > R.z1) return false; for (const b of B) if (!b[4] && b[1] > x0 && b[0] < x1 && b[3] > z0 && b[2] < z1) return false; for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) if (!dry(x0 + (x1 - x0) * i / 4, z0 + (z1 - z0) * j / 4)) return false; return true; }, planted(x0, x1, z0, z1) { let n = 0; for (const b of B) if (b[4] && b[1] > x0 && b[0] < x1 && b[3] > z0 && b[2] < z1) n += b[4].mesh ? 40 : 1; return n; },
      pools: (x0, x1, z0, z1) => B.filter((b) => b[4] && b[4].mesh && b[1] > x0 && b[0] < x1 && b[3] > z0 && b[2] < z1).map((b) => b[4]) };
  }
  // a house's garden, one mesh in the ground's own numbers. Its shapes may be only on the card: `fetch` them back
  const _v = THREE ? new THREE.Vector3() : { x: 0, y: 0, z: 0 };
  function garden(lot, fetch) {
    const m = lot._yard && lot._yard.mesh, G = m && m.geometry; let P = G && G.attributes.position; if (!P || P.isInterleavedBufferAttribute) return null;
    if ((!P.array || (G.index && !G.index.array)) && !(fetch && CBZ.batchReadbackGeo && CBZ.batchReadbackGeo(G))) return null;
    if (G.attributes.position._cbzQ && CBZ.geoExpandAll) CBZ.geoExpandAll(G);      // (packed into short numbers)
    P = G.attributes.position; if (!P || !P.array || (G.index && !G.index.array)) return null;      // (what came back may be another array than the one it had)
    m.updateWorldMatrix(true, false); return { P, I: G.index, at: (i) => _v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld) };
  }
  const SOFT = { patio: 1, table: 1, bed: 1, hedge: 1, tree: 1, bush: 1, planter: 1, lounger: 1, bench: 1, bbq: 1 };
  const long = (k, n) => n * W + KINDS[k].tack + .3;
  const fit = (lot, level) => drain(fitSteps(lot, level));
  function* fitSteps(lot, level) {
    const G = ground(lot), kind = KINDS[level]; if (!kind) return null; let best = null;
    for (let n = kind.max; n >= kind.min && !best; n--) for (let q = 0; q < 4; q++) {
      const L = long(level, n), ry = q * PI / 2, c = Math.round(Math.cos(ry)), s = Math.round(Math.sin(ry)), side = (yield, q % 2), need = D + PORCH + FRONT, hx = (side ? need : L) / 2 + .15, hz = (side ? L : need) / 2 + .15;
      for (let x = G.R.x0 + hx; x <= G.R.x1 - hx + .01; x += .5) for (let z = G.R.z0 + hz; z <= G.R.z1 - hz + .01; z += .5) {
        if (!G.free(x - hx, x + hx, z - hz, z + hz)) continue; const fx = -s, fz = -c, off = need / 2 - D, X = x - fx * off, Z = z - fz * off;       // (X, Z: the middle of the front wall; f: the way it looks)
        let run = FRONT; while (run < 11) { const e = PORCH + run + 1, a = X + fx * e, b = Z + fz * e; const q4 = [a - (side ? .5 : L / 2), a + (side ? .5 : L / 2), b - (side ? L / 2 : .5), b + (side ? L / 2 : .5)]; if (!G.free(...q4) || G.pools(...q4).length) break; run += 1; }
        const back = side ? Math.min(Math.abs(X - fx * D - G.R.x0), Math.abs(X - fx * D - G.R.x1)) : Math.min(Math.abs(Z - fz * D - G.R.z0), Math.abs(Z - fz * D - G.R.z1)), far = Math.hypot(X - lot.cx, Z - lot.cz), v = run * 1.4 - back * .5 - Math.max(0, far - 26) * .6 - G.planted(x - hx, x + hx, z - hz, z + hz) * .12 + ((lot.cx - X) * fx + (lot.cz - Z) * fz) * .04; if (!best || v > best.v) best = { v, x: X, z: Z, y: G.y + (lot._yard ? .05 : 0), q, n, L, run, level };
      }
    }
    // (a pool in the way is filled in: it, or the horses)
    if (best) { const s = best.q % 2, f = best.q === 0 || best.q === 1 ? -1 : 1, a = PORCH + best.run + .2, X = s ? [best.x + f * a, best.x - f * D] : [best.x - best.L / 2, best.x + best.L / 2], Z = s ? [best.z - best.L / 2, best.z + best.L / 2] : [best.z + f * a, best.z - f * D]; best.pools = G.pools(Math.min(...X), Math.max(...X), Math.min(...Z), Math.max(...Z)); }
    return best;
  }

  // the separate things in a garden's mesh (corners in one place belong together): of every triangle, the box of the thing it is a part of
  function things(Y, n) {
    const up = [], at = new Map(), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, T = [], ids = [];
    for (let i = 0; i < n; i++) { Y.at(Y.I ? Y.I.array[i] : i); const k = Math.round(_v.x * 200) + "," + Math.round(_v.y * 200) + "," + Math.round(_v.z * 200); let a = at.get(k); if (a == null) { a = up.length; up.push(a); at.set(k, a); T.push({ x0: _v.x, x1: _v.x, z0: _v.z, z1: _v.z, y1: _v.y }); } ids.push(a); if (i % 3) up[root(a)] = root(ids[i - 1]); }
    T.forEach((t, a) => { const r = T[root(a)]; r.x0 = Math.min(r.x0, t.x0); r.x1 = Math.max(r.x1, t.x1); r.z0 = Math.min(r.z0, t.z0); r.z1 = Math.max(r.z1, t.z1); r.y1 = Math.max(r.y1, t.y1); });
    return (i) => T[root(ids[i])];
  }
  // what grew where it stands is folded to nothing, and given back when it goes: a tree or a bed whole, of a wall or a long path what is in the way
  function weed(H) {
    const m = H.lot._yard && H.lot._yard.mesh; if (!m || H.weeded === m) return; H.weeded = m; H.dug = []; H.moved = null;
    const L = H.at.L / 2 + .3, F = H.F, y = H.at.y + .012, a = F.w(-L, -PORCH - H.at.run - .4), b = F.w(L, D + .2), R = [[Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])]];
    for (const p of H.at.pools || []) { p.mesh.visible = false; p.mesh.getWorldPosition(_v); R.push([_v.x - p.a - .55, _v.x + p.a + .55, _v.z - p.b - .55, _v.z + p.b + .55]); }
    const inside = (x, z) => R.some((r) => x > r[0] && x < r[1] && z > r[2] && z < r[3]), of = (t) => { const w = Math.max(.02, t.x1 - t.x0), d = Math.max(.02, t.z1 - t.z0); return Math.max(...R.map((r) => Math.max(0, Math.min(t.x1, r[1]) - Math.max(t.x0, r[0])) * Math.max(0, Math.min(t.z1, r[3]) - Math.max(t.z0, r[2])))) / w / d; };
    const Y = garden(H.lot, true); if (Y) {
      const { P, I } = Y, n = I ? I.count : P.count, q = P.itemSize, T = things(Y, n), trees = [];
      for (let i = 0; i < n; i += 3) { const t = T(i); if (t.gone == null) { const f = of(t); t.gone = f > .4 || f > .02 && t.y1 > y + .35 && Math.max(t.x1 - t.x0, t.z1 - t.z0) < 3.6; if (t.gone && t.y1 > y + 1.6) trees.push(t); } }
      for (let i = 0; i < n; i += 3) {
        const t = T(i), X = (t.x0 + t.x1) / 2, Z = (t.z0 + t.z1) / 2; let go = t.gone || trees.some((k) => X > k.x0 && X < k.x1 && Z > k.z0 && Z < k.z1 && t.x1 - t.x0 < 1);        // (its trunk goes with a tree)
        if (!go) { let hi = -1e9, x = 0, z = 0; for (let j = 0; j < 3; j++) { Y.at(I ? I.array[i + j] : i + j); hi = Math.max(hi, _v.y); x += _v.x / 3; z += _v.z / 3; } go = hi >= y && inside(x, z); } if (!go) continue;
        if (I) { H.dug.push([i, I.array.slice(i, i + 3)]); I.array[i + 1] = I.array[i + 2] = I.array[i]; } else { H.dug.push([i * q, P.array.slice(i * q, (i + 3) * q)]); for (let j = q; j < 3 * q; j++) P.array[i * q + j] = P.array[i * q + j % q]; }
      }
      if (H.dug.length) (I || P).needsUpdate = true;
    }
    const C = CBZ.colliders || []; H.moved = C.filter((c) => SOFT[c.dressing] && of({ x0: c.minX, x1: c.maxX, z0: c.minZ, z1: c.maxZ }) > .1); if (H.moved.length) { const s = new Set(H.moved); for (let i = C.length - 1; i >= 0; i--) if (s.has(C[i])) C.splice(i, 1); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
  }
  function regrow(H) {
    for (const p of H.at.pools || []) p.mesh.visible = true;
    if (H.dug && H.dug.length && H.weeded === (H.lot._yard && H.lot._yard.mesh)) { const Y = garden(H.lot, true); if (Y) { const a = Y.I || Y.P; for (const [i, was] of H.dug) a.array.set(was, i); a.needsUpdate = true; } }
    if (H.moved && H.moved.length && CBZ.colliders) { CBZ.colliders.push(...H.moved); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); } H.dug = H.moved = H.weeded = null;
  }

  /* ---- THE BUILDING ---------------------------------------------------------- */
  const LOOK = [null, { wall: 0x8d7355, trim: 0x8d7355, door: 0x7a5f42, fence: 0x94805f }, { wall: 0x7c2f22, trim: 0xeee6d2, door: 0x7c2f22, fence: 0xe9e4d6 }, { wall: 0x4a4f47, trim: 0xefe8d6, door: 0x2f4a3a, fence: 0xf0ece0 }];
  /* Two forms of one shape. From as far as the house stands: its walls, doors, roof, posts and rails as single pieces, with all that
     stops a body. Where a board can be told from a board (nearBy): every plank, the racks, the names over the doors, the horses; the
     plain one is put out of sight meanwhile.
     (in steps: a stable was 60 ms in one, on the drive past somebody's house) */
  const drain = (it) => { let r; while (!(r = it.next()).done); return r.value; }, raise = (lot, at) => drain(raiseSteps(lot, at));
  const NOTHING = () => ({});
  function madeOf(at, root) {
    const o = { root, x: at.x, y: at.y, z: at.z, q: at.q, tone: LOOK[at.level] }, F = K.frame(o), M = K.mats(o), look = LOOK[at.level];
    Object.assign(M, { door: K.wood(K.dim(look.door, .8)), stone: CBZ.outskirts.mats().conc(0x6d6a62), roofS: CBZ.outskirts.mats().corr(at.level === 3 ? 0x3c4a45 : 0x5d5148), straw: CBZ.outskirts.mats().paint(0x9a803f), brick: CBZ.outskirts.mats().paint(0x4e3027), brass: CBZ.outskirts.mats().paint(0xa8863f), lamp: CBZ.outskirts.mats().glow(0xffdca0, 1.2) });
    return { F, M };
  }
  function* raiseSteps(lot, at) {
    const k = at.level, n = at.n, L = at.L, x0 = -L / 2, x1 = L / 2, root = rootOf(lot), { F, M } = madeOf(at, root), H = { lot, at, F, k, n, root, key: keyOf(lot), stalls: [], horses: [], B: null, fine: null, sig: "" };
    // (what stops a body is the whole stable's, and nothing of that is drawn here)
    F.put = (key, G) => G; yield* partsSteps(H, F, null); delete F.put; F.solid = F.plat = NOTHING;
    plain(H, F); yield;
    const grp = F.finish(M, { straw: false, water: false }), e = -PORCH - at.run; delete F.solid; delete F.plat; grp.name = "home stable"; grp.userData.dynamic = true; H.plain = grp.children.slice();
    grp.add(K.ground(root, F, [{ x0: x0 - .2, x1: x1 + .2, z0: e - .3, z1: -PORCH + .65, hex: CBZ.FRONTIER ? 0x4c3822 : 0x45341f, y: .012 }])); grp.updateMatrixWorld(true); H.grp = grp; H.cx = at.x; H.cz = at.z; weed(H); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); return H;
  }
  // the same boxes, the boards of a wall as one
  function plain(H, F) {
    const at = H.at, k = H.k, n = H.n, L = at.L, T = KINDS[k].tack, x0 = -L / 2, xs = x0 + T + .15, x1 = L / 2, hi = k > 1 ? 2.75 : 2.7, lo = k > 1 ? 2.75 : 2.2, box = F.box, dw = 1.36, top = 2.3, RZ = D * .5, RY = hi + 1.55;
    const wall = (a, b, y0, y1, z) => box("wall", (a + b) / 2, (y0 + y1) / 2, z, b - a, y1 - y0, .066);
    box("straw", (xs + x1) / 2, .03, D / 2, x1 - xs, .06, D); if (T) box("deck", x0 + T / 2, .05, D / 2, T, .1, D); box(k === 3 ? "brick" : "conc", 0, .04, -PORCH / 2, L, .08, PORCH);
    wall(x0, x1, 0, lo, D); for (const x of [x0, x1]) box("wall", x, hi / 2, D / 2, .07, hi, D + .1); if (k === 3) { box("stone", 0, .32, D + .06, L + .2, .64, .1); for (const s of [x0 - .06, x1 + .06]) box("stone", s, .32, D / 2, .1, .64, D + .2); }
    for (let i = 0; i <= n; i++) { const x = xs + W * i; if (i && i < n) box("boards", x, .77, D / 2, .07, 1.54, D); else if (!i && T) box("boards", x, hi / 2, D / 2, .07, hi, D); box("trim", x, hi / 2, 0, .16, hi, .15); }
    for (let i = 0; i < n; i++) {
      const a = xs + W * i, c = a + W / 2, ox = c + (i % 2 ? 1 : -1) * (dw + .1); wall(a, c - dw / 2, 0, hi, 0); wall(c + dw / 2, a + W, 0, hi, 0); wall(c - dw / 2, c + dw / 2, top, hi, 0);
      for (const s of [-1, 1]) box("trim", c + s * (dw / 2 + .05), top / 2, -.05, .1, top, .06); box("trim", c, top + .06, -.05, dw + .3, .13, .07); box("door", c, .64, 0, dw, 1.18, .05); box("door", ox, 1.78, -.1, dw, .98, .045); for (const [x, y, z, h] of [[c, .14, -.04, .12], [c, 1.15, -.04, .12], [ox, 1.36, -.135, .1], [ox, 2.2, -.135, .1]]) box("trim", x, y, z, dw - .02, h, .03); box(k === 3 ? "brass" : "trim", c, top + .3, -.06, .82, .27, .03);
    }
    if (T) { const c = x0 + T / 2, w = 1.1; wall(x0, c - w / 2, 0, hi, 0); wall(c + w / 2, xs, 0, hi, 0); wall(c - w / 2, c + w / 2, 2.16, hi, 0); for (const s of [-1, 1]) box("trim", c + s * (w / 2 + .05), 1.08, -.05, .1, 2.16, .06); box("trim", c, 2.2, -.05, w + .3, .12, .07); box("panel", c + w / 2 + .52, 1.06, -.14, 1, 2.1, .045); box(k === 3 ? "brass" : "trim", c, 2.5, -.06, .74, .24, .03); }
    roof(H, F, true);
    const e = -PORCH - at.run, W1 = x1 - .1, W0 = x0 + .1, rail = (ax, az, bx, bz, s) => { const len = Math.hypot(bx - ax, bz - az), N = Math.max(1, Math.round(len / 2.5)), al = Math.abs(bx - ax) > Math.abs(bz - az), X = (ax + bx) / 2, Z = (az + bz) / 2; for (let i = 0; i <= N; i++) box("fence", ax + (bx - ax) * i / N, .84, az + (bz - az) * i / N, .16, 1.68, .16); for (const h of [.38, .78, 1.16, 1.5]) box("fence", X + (al ? 0 : .1 * s), h, Z + (al ? .1 * s : 0), al ? len : .045, .15, al ? .045 : len); };
    rail(W0, -PORCH, W0, e, 1); rail(W1, -PORCH, W1, e, -1); rail(W0, e, W1 - 3.1, e, -1); for (const y of [.32, .56, .82, 1.1, 1.4]) box("steel", W1 - 1.55, y, e, 2.8, .035, .035); for (const x of [W1 - 2.9, W1 - 1.5, W1 - .2]) box("steel", x, .86, e, .04, 1.12, .04);
    if (at.run > 4) { F.cyl("galv", W0 + 1.1, .31, e + 1.1, .7, .7, .62, 12, 0, 0, true); F.cyl("water", W0 + 1.1, .53, e + 1.1, .68, .68, .01, 12); } if (T) K.bales(F, x0 + .55, -.45, 1, 2, 1, true);
  }
  // what one sees from the next hill and from the air is the same in both
  function roof(H, F, far) {
    const k = H.k, n = H.n, L = H.at.L, x0 = -L / 2, xs = x0 + KINDS[k].tack + .15, x1 = L / 2, hi = k > 1 ? 2.75 : 2.7, lo = k > 1 ? 2.75 : 2.2, box = F.box;
    if (k === 1) { const a = Math.atan2(.55, D + PORCH + .5), len = Math.hypot(.55, D + PORCH + .5); box("tin", 0, (hi + lo) / 2 + .16, (D - PORCH) / 2, L + .7, .035, len + .1, 0, a); if (!far) for (let i = 0; i <= n; i++) F.bar("timber", xs + W * i, hi + .16, -PORCH, xs + W * i, lo + .02, D, .08, .14); for (const x of [x0, 0, x1]) { box("timber", x, 1.42, -PORCH + .1, .14, 2.84, .14); F.solid(x - .08, x + .08, -PORCH + .02, -PORCH + .18, 0, 2.8); } box("timber", 0, hi + .06, -PORCH + .1, L + .3, .14, .1); F.solid(x0, x1, 0, D, lo, hi); }
    else {
      const RZ = D * .5, RY = hi + 1.55, ex = .45, slope = (z0, y0, z1, y1) => { const len = Math.hypot(z1 - z0, y1 - y0); box("roofS", 0, (y0 + y1) / 2, (z0 + z1) / 2, L + ex * 2, .05, len + .06, 0, -Math.atan2(y1 - y0, z1 - z0)); }; slope(-PORCH - .25, hi + .02, RZ, RY); slope(RZ, RY, D + .5, hi - .3); box("iron", 0, RY + .03, RZ, L + ex * 2, .06, .3);
      for (const s of [-1, 1]) { const G = CBZ.airfieldParts.prism([[-D, hi - .1], [0, hi - .1], [-RZ, RY - .1]], .08).rotateY(PI / 2).translate(s * (L / 2) - .04, 0, 0); F.put("wall", G); for (const [za, ya, zb, yb] of [[-PORCH - .25, hi, RZ, RY], [RZ, RY, D + .5, hi - .3]]) F.bar("trim", s * (L / 2 + ex), ya - .02, za, s * (L / 2 + ex), yb - .02, zb, .05, .2); } F.solid(x0 - .3, x1 + .3, 0, D, hi, RY - .4);
      const P = Math.max(2, Math.round(L / 4.2)); for (let i = 0; i <= P; i++) { const x = x0 + .1 + (L - .2) * i / P; box("trim", x, (hi - .06) / 2, -PORCH + .1, .15, hi - .06, .15); if (k === 3) box("stone", x, .3, -PORCH + .1, .34, .6, .34); F.solid(x - .1, x + .1, -PORCH, -PORCH + .2, 0, hi); for (const s of [-1, 1]) if ((i || s > 0) && (i < P || s < 0)) F.bar("trim", x, hi - .7, -PORCH + .1, x + s * .5, hi - .14, -PORCH + .1, .07); } box("trim", 0, hi - .06, -PORCH + .1, L, .16, .12);
      if (k === 3) cupola(F, RY, RZ, far);
      if (k === 2) { box("trim", 0, RY + .3, RZ, .06, .5, .06); if (!far) vane(F, 0, RY + .5, RZ, .5); }
    }
  }
  function* detailSteps(H) {
    const at = H.at, hold = new THREE.Group(), { F, M } = madeOf(at, hold), B = K.Boards(1024, 512); F.solid = F.plat = NOTHING;
    yield* partsSteps(H, F, B); const done = F.finishSteps(M, { straw: false, water: false, lamp: false }, CBZ.pacer ? CBZ.pacer(3) : null); let r; while (!(r = done.next()).done) yield;
    const grp = r.value, board = B.mesh(0); if (LOTS.get(H.key) !== H) { scrap(grp); scrap(board); board.material.map.dispose(); return; }
    grp.name = "home stable, near"; grp.userData.dynamic = true; grp.add(board); H.B = B; H.board = board; H.fine = grp; H.sig = ""; H.root.add(grp); grp.updateMatrixWorld(true); for (const m of H.plain) m.visible = false;
  }
  const scrap = (q) => { if (q.parent) q.parent.remove(q); q.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); };
  function coarse(H) { empty(H); if (!H.fine) return; for (const m of H.plain) m.visible = true; scrap(H.fine); H.board.material.map.dispose(); H.fine = H.board = H.B = null; }
  // every board of it (B: the names over its doors), and what stops a body
  function* partsSteps(H, F, B) {
    const at = H.at, k = H.k, n = H.n, L = at.L, T = KINDS[k].tack, x0 = -L / 2, xs = x0 + T + .15, x1 = L / 2, hi = k > 1 ? 2.75 : 2.7, lo = k > 1 ? 2.75 : 2.2, box = F.box, midS = (i) => xs + W * (i + .5);
    // ---- floor: straw in the boxes, paving under the roof before them
    box("straw", (xs + x1) / 2, .03, D / 2, x1 - xs, .06, D); if (T) box("deck", x0 + T / 2, .05, D / 2, T, .1, D); box(k === 3 ? "brick" : "conc", 0, .04, -PORCH / 2, L, .08, PORCH); if (k === 3) for (let i = 1; i < L / .5; i++) box("stone", x0 + i * .5, .082, -PORCH / 2, .02, .004, PORCH);
    for (let i = 0; i < n * 14; i++) box("hay", xs + hash(i, 1) * (x1 - xs), .075, .2 + hash(i, 2) * (D - .4), .34, .02, .05, hash(i, 3) * 3);
    yield;
    // ---- the back and the ends
    const plank = (X0, X1, z, top, key) => { for (let y = .14, i = 0; y < top; y += .27, i++) box(key || "wall", (X0 + X1) / 2, y, z, X1 - X0, Math.min(.262, top - y + .13), .06 + .008 * hash(i, 4)); }, wallZ = (x, top0, top1) => { for (let y = .14; y < Math.max(top0, top1); y += .27) box("wall", x, y, D / 2, .07, .262, D + .1); };
    plank(x0, x1, D, lo); wallZ(x0, hi, lo); wallZ(x1, hi, lo); F.solid(x0, x1, D - .08, D + .08, 0, lo); F.solid(x0 - .08, x0 + .08, 0, D, 0, hi); F.solid(x1 - .08, x1 + .08, 0, D, 0, hi);
    if (k === 3) { box("stone", 0, .32, D + .06, L + .2, .64, .1); for (const s of [x0 - .06, x1 + .06]) box("stone", s, .32, D / 2, .1, .64, D + .2); }
    yield;
    // ---- between the boxes: boards to the chest, bars over them
    for (let i = 0; i <= n; i++) { const x = xs + W * i; if (i && i < n || (i === 0 && T)) { for (let y = .14; y < 1.45; y += .27) box("boards", x, y, D / 2, .06, .262, D); box("timber", x, 1.5, D / 2, .09, .09, D); if (k > 1 && !(i === 0 && T)) { for (let z = .2; z < D; z += .14) F.rod("iron", x, 1.54, z, x, 2.3, z, .012, 5); box("iron", x, 2.32, D / 2, .05, .04, D); } else if (T && !i) for (let y = 1.6; y < hi; y += .27) box("boards", x, y, D / 2, .06, .262, D); F.solid(x - .06, x + .06, 0, D, 0, 2.3); } box("trim", x, hi / 2, 0, .16, hi, .15); }
    yield;
    // ---- the front: a half door shut, the top one back against the wall, a name over it
    for (let i = 0; i < n; i++) { yield;
      const c = midS(i), a = xs + W * i, b = a + W, dw = 1.36, top = 2.3; plank(a, c - dw / 2, 0, hi); plank(c + dw / 2, b, 0, hi); for (let y = top + .14; y < hi; y += .27) box("wall", c, y, 0, dw, .262, .07); F.solid(a, c - dw / 2, -.08, .08, 0, hi); F.solid(c + dw / 2, b, -.08, .08, 0, hi); F.window(c - dw / 2, c + dw / 2, -.06, .06, 0, 1.24, .1, 1.2);
      box("trim", c - dw / 2 - .05, top / 2, -.05, .1, top, .06); box("trim", c + dw / 2 + .05, top / 2, -.05, .1, top, .06); box("trim", c, top + .06, -.05, dw + .3, .13, .07);
      for (let j = 0; j < 5; j++) box("door", c - dw / 2 + dw * (j + .5) / 5, .64, 0, dw / 5 - .012, 1.16, .05); box("trim", c, .14, -.04, dw - .02, .12, .03); box("trim", c, 1.15, -.04, dw - .02, .12, .03); F.bar("trim", c - dw / 2 + .08, .18, -.04, c + dw / 2 - .08, 1.12, -.04, .03, .1); box("iron", c, 1.235, 0, dw, .02, .08);      // (iron on the edge: they chew)
      const s = i % 2 ? 1 : -1, ox = c + s * (dw + .1); for (let j = 0; j < 5; j++) box("door", ox - dw / 2 + dw * (j + .5) / 5, 1.78, -.1, dw / 5 - .012, .98, .045); box("trim", ox, 1.36, -.135, dw - .02, .1, .03); box("trim", ox, 2.2, -.135, dw - .02, .1, .03); F.bar("trim", ox - s * (dw / 2 - .08), 1.42, -.135, ox + s * (dw / 2 - .08), 2.14, -.135, .03, .09);
      F.rod(k === 3 ? "brass" : "iron", c + dw / 2 - .1, .96, -.07, c + dw / 2 + .1, .96, -.07, .012, 6); F.cyl("galv", b - .45, 1, D - .3, .17, .13, .3, 14, 0, 0, true); F.cyl("water", b - .45, 1.1, D - .3, .15, .15, .01, 12); K.hayrack(F, a + 1.1, D - .46, true, true);
      const r = [(i % 4) * 256, Math.floor(i / 4) * 80, 256, 80]; box(k === 3 ? "brass" : "trim", c, top + .3, -.06, .82, .27, .03); if (B) B.quad(c, top + .3, -.079, .78, .24, PI, r); const q = F.w(c, 0), h = F.w(c, .92), g0 = F.w(c, -2.2); if (!B) H.stalls.push({ H, i, x: q[0], z: q[1], y: at.y + 1.45, ay: at.y + 1.7, ar: .8, hx: h[0], hz: h[1], out: { x: g0[0], z: g0[1] }, r });
      if (k === 3) { F.rod("brass", a + .02, 2.42, -.08, a + .02, 2.5, -.26, .012, 5); F.cyl("lamp", a + .02, 2.34, -.26, .05, .06, .13, 8); F.cyl("brass", a + .02, 2.43, -.26, .03, .09, .05, 8); }
    }
    yield;
    // ---- the tack room: an open door, a saddle tree on every wall, a trunk
    if (T) {
      const c = x0 + T / 2, dw = 1.1; plank(x0, c - dw / 2, 0, hi); plank(c + dw / 2, xs, 0, hi); for (let y = 2.3; y < hi; y += .27) box("wall", c, y, 0, dw, .262, .07); F.solid(x0, c - dw / 2, -.08, .08, 0, hi); F.solid(c + dw / 2, xs, -.08, .08, 0, hi); for (const s of [-1, 1]) box("trim", c + s * (dw / 2 + .05), 1.08, -.05, .1, 2.16, .06); box("trim", c, 2.2, -.05, dw + .3, .12, .07); box("panel", c + dw / 2 + .52, 1.06, -.14, 1, 2.1, .045);
      for (let i = 0; i < 4; i++) { const y = i % 2 ? .75 : 1.6, x = c + (i < 2 ? -.62 : .62); F.cyl("panel", x, y, D - .5, .15, .15, .7, 12, PI / 2); F.bar("timber", x, y - .4, D - .06, x, y - .1, D - .6, .06); } box("shelf", x0 + .5, .4, 1.3, .7, .55, 1.1); box("iron", x0 + .5, .69, 1.3, .74, .03, 1.14); F.solid(x0, x0 + .9, .7, 1.9, 0, .7); box("shelf", xs - .1, 1.9, 1.8, .04, .1, 2.2); for (let i = 0; i < 6; i++) F.rod("iron", xs - .12, 1.9, .9 + i * .36, xs - .24, 1.96, .9 + i * .36, .012, 5);
      const r = [0, 200, 256, 64]; if (B) { const X = B.x; X.fillStyle = k === 3 ? "#a8863f" : "#efe8d6"; X.fillRect(...r); K.letter(X, "TACK", 128, 233, 220, 44, "#2a1a12"); B.quad(c, 2.5, -.079, .7, .18, PI, r); } box(k === 3 ? "brass" : "trim", c, 2.5, -.06, .74, .24, .03); H.tack = F.w(c, D - 1.5);
    }
    yield;
    roof(H, F);
    yield;
    // ---- the paddock: rails on three sides, a gate, water, bales by the wall
    const e = -PORCH - at.run, W1 = x1 - .1, W0 = x0 + .1; K.rails(F, W0, -PORCH, W0, e); K.rails(F, W1, -PORCH, W1, e, { side: -1 }); K.rails(F, W0, e, W1 - 3.1, e, { side: -1 }); K.gate(F, W1 - 3, e, W1 - .1, e); if (at.run > 4) K.tank(F, W0 + 1.1, e + 1.1, .7); if (T) K.bales(F, x0 + .55, -.45, 1, 2, 1, true);
    F.plat(x0, x1, e, -PORCH, .035); F.plat(x0, x1, -PORCH, D, .08);
  }
  function cupola(F, RY, RZ, far) {
    F.box("trim", 0, RY + .3, RZ, 1.3, .8, 1.3); for (const s of [-1, 1]) if (far) { F.box("wall", s * .655, RY + .36, RZ, .02, .53, .9); F.box("wall", 0, RY + .36, RZ + s * .655, .9, .53, .02); } else { for (let i = 0; i < 5; i++) { F.box("wall", s * .66, RY + .12 + i * .12, RZ, .02, .05, .9); F.box("wall", 0, RY + .12 + i * .12, RZ + s * .66, .9, .05, .02); } } const G = new THREE.ConeGeometry(1.15, .75, 4, 1); G.rotateY(PI / 4); G.translate(0, RY + 1.07, RZ); F.put("roofS", G); if (!far) vane(F, 0, RY + 1.4, RZ, .8);
  }
  // a running horse on a rod, over the points of the compass
  function vane(F, x, y, z, s) {
    F.rod("iron", x, y, z, x, y + .9 * s, z, .014, 6); F.rod("iron", x - .3 * s, y + .3 * s, z, x + .3 * s, y + .3 * s, z, .01, 5); F.rod("iron", x, y + .3 * s, z - .3 * s, x, y + .3 * s, z + .3 * s, .01, 5);
    const H = [[-.5, .1], [-.42, .2], [-.3, .24], [-.05, .22], [.12, .25], [.27, .42], [.33, .46], [.36, .41], [.47, .33], [.44, .28], [.34, .3], [.26, .17], [.4, .1], [.52, .13], [.5, .08], [.36, .04], [.2, .08], [.02, .08], [-.12, .06], [-.3, -.04], [-.44, -.06], [-.42, -.02], [-.28, .06], [-.34, .12]], sh = new THREE.Shape(H.map(([a, b]) => new THREE.Vector2(a * s, b * s))), G = new THREE.ExtrudeGeometry(sh, { depth: .02, bevelEnabled: false }); G.translate(x, y + .78 * s, z - .01); F.put("iron", G);
  }
  const rootOf = () => (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;

  /* ---- WHO STANDS IN IT -------------------------------------------------------- */
  // the people of a house that is not yours keep horses too
  function theirs(H) { const L = [], s0 = Math.round(H.cx * 3 + H.cz * 7); for (let i = 0; i < Math.min(H.n - 1, 1 + H.k); i++) { const r = S.roll({ breed: ["thoroughbred", "arabian", "quarter", "paint", "pony"][(Math.abs(s0) + i * 2) % 5], seed: S.dice(s0 + i * 13)() * 1e9 | 0, lift: .5 }); r.not = 1; L.push(r); } return L; }
  function people(H) { return own(H.lot) ? S.at(H.key) : H.their || (H.their = theirs(H)); }
  function fill(H) {
    const L = people(H).slice(0, H.n), sig = L.map((h) => h.id + h.name + h.seed + JSON.stringify(h.tack)).join() + "|" + (own(H.lot) ? JSON.stringify(S.room()) : ""); if (sig === H.sig) return;
    if (CBZ.animalMesh && CBZ.animalMesh.ready && L.some((h) => !CBZ.animalMesh.ready("horse", S.bodySpec(h).breed))) return; H.sig = sig;          // (their bodies first, a piece at a time)
    empty(H); const X = H.B.x; H.stalls.forEach((st, i) => { const h = L[i], r = st.r; st.h = h || null; X.fillStyle = H.k === 3 ? "#a8863f" : "#efe8d6"; X.fillRect(r[0], r[1], r[2], r[3]); if (h) K.letter(X, h.name, r[0] + 128, r[1] + 42, 236, 44, "#24170f"); if (h) { const b = CBZ.horses.make(Object.assign(S.bodySpec(h), { tack: {} })); if (b) { b.group.userData.dynamic = true; H.root.add(b.group); H.horses.push({ b, st, h, t: hash(h.seed, 1) * 9, back: 0, to: 0, k: hash(h.seed, 5) }); } } }); H.board.material.map.needsUpdate = true;
    if (H.tack && own(H.lot) && CBZ.tackShop) hangTack(H);
  }
  // what you own and no horse is wearing, on the trees and pegs of the tack room
  function hangTack(H) {
    const F = H.F, G = H.gear = new THREE.Group(), T = CBZ.tackShop, room = S.room(), x0 = -H.at.L / 2, w = KINDS[H.k].tack, c = x0 + w / 2, L = Object.keys(room).filter((k) => room[k] > 0 && T.ITEMS[k]), of = (s) => L.filter((k) => T.ITEMS[k].slot === s);
    of("saddle").slice(0, 4).forEach((id, i) => { const m = T.saddleMesh(id); m.position.set(c + (i < 2 ? -.62 : .62), (i % 2 ? .75 : 1.6) + .16, D - .5); m.rotation.y = PI / 2; G.add(m); }); of("bridle").slice(0, 4).forEach((id, i) => { const m = T.bridleMesh(id); m.position.set(x0 + w - .22, 1.94, .95 + i * .5); m.rotation.y = PI; G.add(m); }); of("pad").slice(0, 4).forEach((id, i) => { const m = T.foldMesh(id, .5, .09, .42); m.position.set(x0 + .5, .7 + i * .095, 1.3); G.add(m); });
    G.position.set(F.ox, F.oy, F.oz); G.rotation.y = F.ry; H.root.add(G);
  }
  function empty(H) { for (const q of H.horses.splice(0)) q.b.dispose(); if (H.gear) { H.root.remove(H.gear); H.gear = null; } }
  // they stand at the door and look at who comes; now and then one goes back for a mouthful
  const C = { x: 0, y: 0, z: 0, heading: 0, alert: 0, graze: 0, lookYaw: 0, ground: null };
  const NOSE = new THREE.Vector3();
  function noseOf(q) { const T = CBZ.tack, rig = T && T.horseOf(q.b.group); if (!rig || !rig.mesh || !T.ready()) return null; const k = rig.T.key || "", p = T.point(k.slice(k.indexOf("|") + 1), "chin"); return p ? T.at(rig, p, 1, NOSE).y : null; }
  function live(H, dt, P) {
    const f = H.F.dir(0, -1), head = Math.atan2(f[1], f[0]);
    for (const q of H.horses) {
      q.t -= dt; const st = q.st, d = Math.hypot(P.x - st.x, P.z - st.z), near = d < 9; if (q.t <= 0) { q.to = near || q.to ? 0 : hash(q.k * 97, Math.floor(P.x + q.t * 50)) < .45 ? 1.3 : 0; q.t = 5 + 11 * hash(q.k * 31, st.i + d); } if (near && d < 5) q.to = 0;
      const v = Math.max(-.5, Math.min(.5, (q.to - q.back) * 1.4)); q.back += v * dt; const bk = q.back + (q.in || 0); C.x = st.hx - f[0] * bk; C.z = st.hz - f[1] * bk; C.y = H.at.y + .06; C.heading = head; C.alert = d < 14 || q.back < .5 ? 1 : 0; C.graze = q.to && q.back > .6 ? .55 : 0;
      let a = Math.atan2(P.z - st.z, P.x - st.x) - head; while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; C.lookYaw = d < 16 && Math.abs(a) < 1.7 ? Math.max(-.9, Math.min(.9, a)) : 0; q.b.drive(dt, C);
      const nose = noseOf(q); if (nose != null) { const low = nose < H.at.y + 1.34 && q.back < .9; q.in = Math.max(0, Math.min(.95, (q.in || 0) + (low ? 1.6 : nose > H.at.y + 1.42 ? -.5 : 0) * dt)); }
    }
  }

  /* ---- STANDING THEM UP AS YOU COME, TAKING THEM DOWN AS YOU GO --------------------- */
  const PLAN = new Map();                                                      // place id -> where it fits (worked out once)
  const planFor = (lot, k) => drain(planSteps(lot, k)), stand = (lot, level) => { settle(); return drain(standSteps(lot, level)); };
  function* planSteps(lot, k) { const id = keyOf(lot) + "|" + k; if (PLAN.has(id)) return PLAN.get(id); const at = yield* fitSteps(lot, k); if (!(lot._yard && lot._yard.mesh) || garden(lot)) PLAN.set(id, at); return at; }
  function* standSteps(lot, level) { const k = keyOf(lot), at = yield* planSteps(lot, level); if (!at) return null; yield; drop(k); const H = yield* raiseSteps(lot, at); LOTS.set(k, H); return H; }
  function drop(k) { const H = LOTS.get(k); if (!H) return; LOTS.delete(k); coarse(H); regrow(H); scrap(H.grp); const cs = new Set(H.F.cols), ps = new Set(H.F.plats); if (CBZ.colliders) for (let i = CBZ.colliders.length - 1; i >= 0; i--) if (cs.has(CBZ.colliders[i])) CBZ.colliders.splice(i, 1); if (CBZ.platforms) for (let i = CBZ.platforms.length - 1; i >= 0; i--) if (ps.has(CBZ.platforms[i])) CBZ.platforms.splice(i, 1); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
  const A = () => CBZ.city && CBZ.city.arena;
  function lots() { const L = [], a = A(); if (!a || !a.lots) return L; for (const l of a.lots) if (HAVE[nameOf(l)] && l.building && !l.demolished) L.push(l); if (CBZ.cityPlots && CBZ.cityPlots.list) for (const p of CBZ.cityPlots.list()) if (p.lot && !L.includes(p.lot)) L.push(p.lot); return L; }
  function listed(lot, k) {                                                    // the horses' own list of where they can stand
    const id = keyOf(lot), at = planFor(lot, k); if (!at) return; S.place({ id, name: nameOf(lot), stalls: at.n, x: at.x, z: at.z, reach: 22, mine: () => own(lot) && levelOf(lot) > 0 });
  }
  // one at a time, begun when you come into its neighbourhood; what is begun is always finished, and only then taken down again
  let rising = null;
  const settle = () => { const J = rising; rising = null; if (J) J.finish(); };
  function rise(lot, level, P) { if (CBZ.inPieces && !CBZ.cardUp) rising = CBZ.inPieces(standSteps(lot, level), { name: "a stable", near: true }); else whole(lot, level, P); }
  function whole(lot, level, P) { const H = stand(lot, level); if (H && P && Math.hypot(H.cx - P.x, H.cz - P.z) < nearBy()) drain(detailSteps(H)); return H; }
  // how far a stable is drawn: until it is a line on the ground, no further than its house stands (a roof seen from the air is more than a wall)
  const reach = (P) => { const s = CBZ.sight && CBZ.sight(), t = CBZ.sightTo; return Math.min(s && s.build || 1000, Math.max(480, t ? t(CBZ.aloft && CBZ.aloft(P.y) ? 8 : 5.5) : 0)); };
  // where a horse's head over its door, or a board of that door, is to be made out
  const nearBy = () => Math.max(120, CBZ.sightTo ? CBZ.sightTo(.7) : 0);
  const stands = (l) => { const q = l.building && l.building.group; return !q || !!q.parent; };
  let slow = 0, of = null;
  function look(P) {
    if (rising) { if (!rising.done && rootOf() === of) return; settle(); }
    const root = rootOf(); if (of !== root) { of = root; forgetOrders(); for (const k of Array.from(LOTS.keys())) drop(k); PLAN.clear(); }
    // (one he comes near to has its boards first)
    const R = reach(P), R1 = nearBy(); for (const H of LOTS.values()) { const d = Math.hypot(H.cx - P.x, H.cz - P.z); if (H.fine ? d > R1 * 1.35 : d < R1) { if (H.fine) { if (!CBZ.unseen || CBZ.unseen(H.grp)) coarse(H); } else if (CBZ.inPieces && !CBZ.cardUp) { rising = CBZ.inPieces(detailSteps(H), { name: "a stable's boards", near: true }); return; } else drain(detailSteps(H)); } }
    for (const l of lots()) { const k = levelOf(l), id = keyOf(l), d = Math.hypot(l.cx - P.x, l.cz - P.z), H = LOTS.get(id); if (k && own(l)) listed(l, k); if (ORDER.has(id)) { if (H) weed(H); } else if (H && (H.k !== k || d > R * 1.12)) { if (!CBZ.unseen || CBZ.unseen(H.grp)) drop(id); } else if (H) weed(H); else if (k && d < R && stands(l)) { rise(l, k, P); return; } }
    // (a house you no longer own: his horses wait for him outside it)
    for (const h of S.owned()) if (String(h.where).startsWith("home:")) { const p = h.where.slice(5).split(",").map(Number); if (!S.places().some((q) => q.id === h.where) && Math.hypot(p[0] - P.x, p[1] - P.z) < 170 && ready > 8) { h.where = "out"; h.at = { x: p[0] + 4, z: p[1] + 4 }; const a = A(), l = a && a.lots && a.lots.find((q) => keyOf(q) === "home:" + p.join(",")), f = l && CBZ.cityLotFront && CBZ.cityLotFront(l); if (f) h.at = { x: f.x + f.ox * 6, z: f.z + f.oz * 6 }; S.keep(); } }
  }
  let ready = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(54.5, function (dt) {
    if (g.mode !== "city" || !CBZ.player || !CBZ.player.pos || !CBZ.outskirts || !CBZ.horses) return; const P = CBZ.player.pos; ready += dt; slow -= dt; if (slow <= 0 && ready > 1) { slow = .6; look(P); }
    for (const H of LOTS.values()) if (H.fine) { fill(H); live(H, dt, P); }
  });
  if (CBZ.onReset) CBZ.onReset(() => { settle(); forgetOrders(); for (const k of Array.from(LOTS.keys())) drop(k); PLAN.clear(); ready = 0; });

  /* ---- ASKED FOR AND PAID FOR ----------------------------------------------------- */
  // ordered or taken down: the deed and the money are settled at once, the building goes up or comes down while nobody
  // is looking at the lot (it used to stand there, or be gone, as the button was pressed)
  const ORDER = new Map();                                                     // place id -> the change still to be made
  function forgetOrders() { for (const J of ORDER.values()) J.off(); ORDER.clear(); }
  function build(lot, level) {
    const p = plotOf(lot); if (p && p.data) { p.data.stable = level; if (CBZ.cityPlots.save) CBZ.cityPlots.save(); }
    const k = keyOf(lot), was = ORDER.get(k); if (was) { was.off(); ORDER.delete(k); }
    if (level) listed(lot, level);
    settle();
    const root = rootOf(); let made = null; const swap = () => { ORDER.delete(k); if (rootOf() !== root) return; settle(); if (level && !lot.demolished) made = whole(lot, level, CBZ.player && CBZ.player.pos); else drop(k); };
    const H = LOTS.get(k), at = level ? planFor(lot, level) : null;
    if (!CBZ.unseen || (!H && !at)) { swap(); return made; }
    // what stands there now and what is to stand there, asked as one
    const span = (a) => Math.max(a.L, a.run + D) / 2 + 2, A0 = H ? H.at : at, A1 = at || A0;
    const J = CBZ.unseen({ x: (A0.x + A1.x) / 2, z: (A0.z + A1.z) / 2, y: A1.y, r: Math.hypot(A0.x - A1.x, A0.z - A1.z) / 2 + Math.max(span(A0), span(A1)), h: 4.5 }, swap);
    if (!J.done) ORDER.set(k, J);
    return made;
  }
  const priceOf = (lot, i) => { const k = levelOf(lot); return KINDS[i].cost - (k ? Math.round(KINDS[k].cost * .6) : 0); };
  function order(plot, level) {
    const lot = plot.lot, at = planFor(lot, level), c = priceOf(lot, level), no = (msg) => ({ ok: false, msg });
    if (!own(lot)) return no("It is not your land."); if (!at) return no("There is no room for it on this lot."); if (S.at(keyOf(lot)).length > at.n) return no("Move the horses first."); if (!S.pay(c)) return no("You need " + usd(c) + ".");
    build(lot, level); if (CBZ.sfx) CBZ.sfx("coin"); return { ok: true, msg: KINDS[level].name + (ORDER.has(keyOf(lot)) ? " ordered" : " built") + ". Room for " + at.n + "." };
  }
  function down(plot) { const lot = plot.lot; if (S.at(keyOf(lot)).length) return { ok: false, msg: "Move the horses first." }; build(lot, 0); return { ok: true, msg: ORDER.has(keyOf(lot)) ? "The stable will be taken down." : "The stable is down." }; }
  // what can be ordered for this lot: a bigger one than stands, if it fits
  const choices = (lot) => { const L = []; if (!lot || lot.demolished || !(lot.isLandParcel || lot.survey || lot.outskirtsId || lot.metroHome || (lot.building && lot.building.home))) return L; for (let i = levelOf(lot) + 1; i <= 3; i++) { const at = planFor(lot, i); if (at && !L.some((q) => q.at.n === at.n && i < 3)) L.push({ i, at, cost: priceOf(lot, i) }); } return L; };
  // the address post's panel (city/plots.js), and the same on the deed in the phone (city/phone_apps.js)
  function section(plot) {
    const lot = plot.lot, k = lot ? levelOf(lot) : 0, tell = (r) => note(r.msg, 3), rows = choices(lot).map((q) => ({ text: KINDS[q.i].name + ", " + q.at.n + " horses" + wet(q), buttons: [{ label: "Build " + usd(q.cost), onClick: () => tell(order(plot, q.i)) }] }));
    if (k) rows.push({ text: KINDS[k].name, buttons: [{ label: "Take down", disabled: S.at(keyOf(lot)).length > 0, onClick: () => tell(down(plot)) }] }); return rows.length ? { title: "Stable", rows } : null;
  }
  const wet = (q) => (q.at.pools && q.at.pools.length ? ", where the pool is" : "");
  const deeds = (plot) => choices(plot.lot).map((q) => ({ label: KINDS[q.i].name + ", " + q.at.n + " horses" + wet(q) + " (" + usd(q.cost) + ")", run: () => order(plot, q.i) }));

  /* ---- AT A STALL DOOR -------------------------------------------------------------- */
  let wired = false;
  function wire() {
    if (!wired && CBZ.cityPlots && CBZ.cityPlots.addPanelSection) { wired = true; CBZ.cityPlots.addPanelSection(section); }
    const I = CBZ.interactions; if (!I || !I.registerFixtures || wire.done) return; wire.done = true; const L = [], asIs = (s) => { const V = CBZ.cityVerbWord; if (V && V.keep) V.keep(s); return s; }, his = (s) => !!(s.h && !s.h.not), T = () => CBZ.tackShop;
    const beside = (s) => { const P = CBZ.player.pos; return S.owned().filter((h) => h.where === "out" && S.actor(h.id) && !S.actor(h.id).ridden).map((h) => [h, Math.hypot(S.actor(h.id).pos.x - P.x, S.actor(h.id).pos.z - P.z)]).filter((q) => q[1] < 14).sort((a, b) => a[1] - b[1]).map((q) => q[0])[0]; };
    const wearing = (h, slot) => { const have = Object.keys(S.room()).filter((k) => S.has(k) && T().ITEMS[k] && T().ITEMS[k].slot === slot).slice(0, h.tack[slot] ? 2 : 3).map((k) => ({ id: "stall-on-" + k, label: asIs(T().ITEMS[k].name), fn: () => S.equip(h.id, slot, k) })); if (h.tack[slot]) have.push({ id: "stall-off-" + slot, label: "Take off", fn: () => S.equip(h.id, slot, null) }); return have; };
    I.registerFixtures({ id: "home-stall", kind: "home-stall", prio: 9, thumb: true,
      list: (c, x, z) => { L.length = 0; for (const H of LOTS.values()) if (Math.hypot(H.cx - x, H.cz - z) < 24 && own(H.lot) && levelOf(H.lot)) for (const s of H.stalls) if (Math.hypot(s.x - x, s.z - z) < 4.6 && (his(s) || beside(s))) L.push(s); return L.length ? L : null; },
      reach: () => 3.4, dot: () => .72, name: (s) => (his(s) ? s.h.name : "Empty stall"),
      verbs: [
        { id: "stall-out", slot: "e", prio: 7, label: "Lead out", canShow: his, onSelect: (s) => { S.saddleUp(s.h.id); const h = s.h; if (S.bringOut(h.id, s.out.x, s.out.z)) s.H.sig = ""; } },
        { id: "stall-care", slot: "e", prio: 5, label: "Care", canShow: his, onSelect: () => {}, next: (s) => { const h = s.h, V = []; const food = Object.keys(S.FOOD).find((f) => (g.cityInv || {})[f] > 0); if (food) V.push({ id: "stall-feed", label: "Feed", fn: () => { S.feed(h.id); note(h.name + " eats out of your hand."); } }); if (CBZ.horsePapers) V.push({ id: "stall-papers", label: "Papers", fn: () => CBZ.horsePapers.open(h.id) }); if (h.brushed == null || S.hours() - h.brushed >= 6) V.push({ id: "stall-brush", label: "Brush", fn: () => { S.brush(h.id); note(h.name + " leans into the brush."); } }); if (h.hurt || h.state.hp < .97) V.push({ id: "stall-vet", label: asIs("Vet " + usd(S.vetFee(h))), fn: () => note(S.vet(h.id) ? "The vet has seen to " + h.name + "." : "You can't pay the vet.") }); return V.length ? V : [{ id: "stall-fine", label: "Pat", fn: () => S.near(h, .01) }]; } },
        { id: "stall-tack", slot: "e", prio: 4, label: "Tack", canShow: (s) => his(s) && ["saddle", "pad", "bridle"].some((k) => wearing(s.h, k).length), onSelect: () => {}, next: (s) => [["saddle", "Saddle"], ["pad", "Blanket"], ["bridle", "Bridle"]].filter((q) => wearing(s.h, q[0]).length).map((q) => ({ id: "stall-" + q[0], label: q[1], next: () => wearing(s.h, q[0]) })) },
        { id: "stall-in", slot: "e", prio: 7, label: (s) => { const h = beside(s); return asIs("Put " + (h ? h.name : "him") + " in"); }, canShow: (s) => !s.h && !!beside(s), onSelect: (s) => { const h = beside(s); if (h) S.putUp(h.id, s.H.key); } },
      ] });
    if (I.describe) I.describe("home-stall", (s) => ({ label: his(s) ? s.h.name : "Empty stall", note: his(s) ? S.status(s.h.id) : "" }));
  }
  wire(); if (CBZ.onUpdate) CBZ.onUpdate(46.95, () => { if (!wire.done || !wired) wire(); });
  CBZ.homeStable = { KINDS, HAVE, fit, build, remove: (lot) => build(lot, 0), order, section, deeds, down, levelOf, keyOf, plan: planFor, stand, drop, raise: (lot, at) => { const H = raise(lot, at); LOTS.set(H.key, H); drain(detailSteps(H)); return H; }, all: () => Array.from(LOTS.values()), forget: () => PLAN.clear(), _fill: fill, _live: live };
})();
