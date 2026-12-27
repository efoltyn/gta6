/* lab kit "houses": a row of ordinary homes on their own lots, the way a town
   lays them (city/house_yard.js houseLot.plan, cityMakeBuilding,
   houseLot.dress, at city/towngen.js's own sizes), on one block of real street.

   lab.html?kit=houses&style=ranch,adobe,trailer&tier=mid&storeys=1&seed=0
     style    one a lot, left to right (a town's own order of picking is by wealth)
     tier     shack | poor | mid | rich, one or one a lot: the lot's size and its yard
              ("metrohouse:wood|brick|stucco": a metro suburb's, from its own spec, with no yard)
     storeys  one or one a lot
     seed     moves the row to other ground, so every hash of place deals again
     yard     0 = the shells alone
     hang     0 = gates and garage doors as they are far off
     far      1 = the row as it is from 80 m on (city/metro_fabric.js), its real homes taken down; 2 = both, the far ones behind
     fab      look (brick | victorian | stone ...) = a metro's homes instead, off its plan's records (city/metro_fabric.js): a terrace, two walk-ups,
              four houses; as they are up close, and behind them as they are from afar
     exposure, sun   the film's exposure; how far east the sun stands
     dump     1 = what the triangles are, by mesh; 2 = and by the line that lays them
   Cameras: at:x,y,z:lx,ly,lz with the row about 0,0, the street at +z; a lot is
   18 m wide (20 for the rich), so lot i of n stands at x = (i - (n - 1) / 2) * 18.
   probe(): draws and triangles a lot, shell and yard. */
CBZ.lab.kit("houses", {
  about: "a row of town homes with their yards at a town's own sizes; draws and triangles a lot",
  uses: ["street", "building"],
  files: ["src/core/drawpack.js", "src/world/propkit.js", "src/world/propmodels.js", "src/world/propmodels_country.js", "src/world/propmodels_yard.js", "src/city/house_yard.js", "src/world/island_dressing.js", "src/city/interiorlight.js", "src/city/metro_fabric.js", "src/city/house_metro.js"],
  params: { style: "ranch,brickhouse,trailer", tier: "mid", storeys: "1", seed: "0", yard: "1", hang: "1", far: "0", fab: "0", exposure: "0.62", sun: "34" },
  duration: 0.5,
  setup: async function (W, P) {
    if (P.fab && P.fab !== "0") return this.fabric(W, P);
    const THREE = window.THREE, styles = String(P.style).split(","), n = styles.length;
    const of = function (v, i) { const a = String(v).split(","); return a[Math.min(i, a.length - 1)]; };
    const LW = /rich/.test(P.tier) ? 20 : 18, LD = 26, seed = +P.seed || 0;
    // the lab's stage rig and the game's own (core/lights.js) are both lit: a pale wall burns out and its boards are gone
    W.scene.traverse(function (o) { if (o.isLight && o !== CBZ.sun && o !== CBZ.hemi) o.intensity = 0; });
    if (CBZ.renderer) CBZ.renderer.toneMappingExposure = +P.exposure;     // (0.62: about where the game's film grade leaves a mid tone)
    W.scene.background = new THREE.Color(0x5f86ad); W.scene.traverse(function (o) { if (o.isMesh && o.material && o.material.side === THREE.BackSide && o.geometry.type === "SphereGeometry") o.visible = false; });
    CBZ.sun.position.set(+P.sun || 34, 52, 40); CBZ.sun.castShadow = true;
    { const c = CBZ.sun.shadow.camera; c.left = c.bottom = -34; c.right = c.top = 34; c.near = 5; c.far = 160; c.updateProjectionMatrix(); CBZ.sun.shadow.mapSize.set(2048, 2048); }
    const S = W.add("street", { name: "street", lot: [n * LW, LD], footway: 2.2, road: 12 });
    if (P.dump === "2") this.trace();
    const HL = CBZ.houseLot, rows = this.rows = [];
    const grass = new THREE.Mesh(new THREE.BoxGeometry(n * LW, 0.04, LD), new THREE.MeshLambertMaterial({ color: P.ground ? parseInt(P.ground, 16) : 0x33491f }));
    grass.position.set(0, S.kit.profile.yLot - 0.014, 0); grass.receiveShadow = true; W.scene.add(grass);
    // the hashes are of the place: a row somewhere else is another row, so the ground is told a lie and the root is moved back
    for (let i = 0; i < n; i++) {
      const st = Math.max(1, +of(P.storeys, i) || 1), SH = of(P.tier, i) === "shack", tier = SH ? "poor" : of(P.tier, i), style = styles[i], TR = style === "trailer";
      const cx = (i - (n - 1) / 2) * LW, dx = seed * 137, root = new THREE.Group(); W.scene.add(root); root.name = "home-" + i;
      const holder = new THREE.Group(); holder.name = "homeRoot"; root.add(holder);
      const p = HL.plan({ cx: cx + dx, cz: 0, w: LW, d: LD, nx: 0, nz: 1,
        want: SH ? { w: 6.6, d: 5.6 } : TR ? { w: Math.min(16, LW - 2 * HL.SIDE), d: 8.6 } : { w: Math.min(tier === "poor" ? 10.4 : tier === "rich" ? 13.5 : 12.5, LW - 2 * HL.SIDE), d: Math.min(tier === "poor" ? 9.2 : 11.5, LD * (st >= 2 ? 0.6 : 0.55)) },
        minW: SH ? 6 : TR ? 11 : undefined, minD: SH ? 5.2 : TR ? 8.4 : st >= 2 ? 9 : 8,
        garage: !TR && !SH && st <= 3 && (tier !== "poor" || CBZ.hash01(cx + dx, 0, 0x9a8) < 0.4), garageW: tier === "rich" ? HL.GARAGE2 : undefined, tier: tier });
      if (/^metrohouse/.test(style)) { this.metro(holder, rows, cx + dx, st, tier, style.split(":")[1] || "wood", i); root.position.x = -dx; continue; }
      const b = CBZ.cityMakeBuilding(holder, p.x, p.z, p.w, p.d, st, 0x8a8f96, 1, { stairs: false, retail: false, storefront: false, showroom: false, fh: TR ? 2.8 : undefined, dress: { style: style },
        backDoor: st >= 2 ? { t: p.w * 0.22 } : undefined });
      if (CBZ.cityFlushPools) CBZ.cityFlushPools();
      const shell = this.count(holder);
      const yr = P.yard === "0" ? null : HL.dress(holder, Object.assign({}, p, { y: S.kit.profile.yLot + 0.006, storeys: st, tier: tier, wealth: tier === "poor" ? 0.2 : tier === "rich" ? 0.85 : 0.5, lot: { building: b } }));
      if (CBZ.cityFlushPools) CBZ.cityFlushPools();
      const all = this.count(holder);
      root.position.x = -dx;
      rows.push({ b: b, fh: TR ? 2.8 : 0, style: style, worn: b.dressStyle, storeys: st, tier: tier, w: +p.w.toFixed(1), d: +p.d.toFixed(1), garage: !!p.garage, draws: all[0], tris: all[1], shellDraws: shell[0], shellTris: shell[1], yard: !!yr });
    }
    if (HL.hang && P.hang !== "0") { HL.hang(); W.scene.traverse(function (o) { if (o.isInstancedMesh && /^house-lot-/.test(o.name)) { o.position.x = -seed * 137; o.updateMatrix(); } }); }
    this.S = S;
    if (+P.far) await this.away(W, P, S, seed);
  },
  fabric: function (W, P) {
    const THREE = window.THREE, B = [], s = (+P.seed || 1) * 137, WALL = [0x8a4a38, 0x9a6a50, 0xb59a7a, 0x7c3b30, 0xc4b59a, 0x6f5648], H = CBZ.hash01; let x = -44;
    const put = function (o, w) { B.push(Object.assign({ x: s + x + w / 2, w: w, rot: 0, glass: 0x3a444e, dist: 0 }, o)); x += w; };
    for (let i = 0; i < 6; i++) { const st = i < 4 ? 3 : 2; put({ z: 0, d: 12, h: st * 3.1 + 0.9, st: st, fh: 3.1, type: "row", style: "row", wall: WALL[i < 4 ? 0 : 4], roof: i === 5 ? "mansard" : "flat", face: "n", yd: 15, ye: i === 5 ? 1 : 0 }, 6.2); }
    for (let i = 0; i < 2; i++) { x += 4; const st = i ? 4 : 3; put({ z: -1, d: 15, h: st * 3.1, st: st, fh: 3.1, type: "apt", style: "brick", wall: WALL[i ? 1 : 3], roof: "flat" }, i ? 26 : 18); }
    x = -40; for (let i = 0; i < 4; i++) { put({ z: 42, d: 9 + 2 * H(i, s, 3), h: 3.2 * (1 + i % 2), st: 1 + i % 2, fh: 3.2, type: "house", style: "house", wall: [0xcfc8b8, 0x8fa0a8, 0xa85a42, 0xd8cfb0][i], roof: i % 2 ? "hip" : "gable", roofCol: 0x444040, garage: i !== 1 }, 13.5); x += 6; }
    const M = CBZ.metroFabric.build({ id: "lab", key: "lab", bldgs: B, districts: [{ look: { grammar: P.fab } }], blocks: [], stations: [], segs: [] }, { far: true });
    for (const t of M.tiles) for (const k of ["mesh", "far"]) if (t[k]) { const g = new THREE.Group(); g.position.set(-s, 0, k === "far" ? -60 : 0); g.add(t[k]); t[k].visible = true; W.scene.add(g); }
    this.rows = []; this.farTris = M.stats.far.triangles; this.said = "near " + M.stats.triangles + " triangles";
  },
  /* The same row as its far copies: every shell measured as tools/far-roofs.mjs measures it, its record written as city/metro.js
     writes one, drawn by city/metro_fabric.js at the kerb where the real one stood. */
  away: async function (W, P, S, seed) {
    const THREE = window.THREE, { over } = await import("/tools/lib/far-over.mjs"), B = [], dx = seed * 137, y = S.kit.profile.yLot + 0.006;
    for (const r of this.rows) {
      const b = r.b; if (!b) { if (r.rec) B.push(r.rec); continue; }
      const k = CBZ.cityShellSkin ? CBZ.cityShellSkin(b.ox, b.oz, b.w, b.d, r.storeys, 1, 0x8a8f96, { dress: { style: r.style }, fh: r.fh }) : null, brick = /brick/.test(r.style);
      const o = over(THREE, b, null); r.over = o.list.length + " solids, lacks " + o.lack.toFixed(1) + ", too much " + o.more.toFixed(1); if (P.dump) r.names = (r.names || "") + " roofs " + JSON.stringify((CBZ.HOUSE_PARTS.palAt(b.ox, b.oz) || {}).roofs) + " far " + (k ? k.hex.toString(16) : "-") + " " + o.list.map(function (q) { return "#" + (q[0] >>> 0).toString(16) + " " + q.slice(1).join(","); }).join(" | ");
      B.push({ type: "house", x: b.ox, z: b.oz, y: 0, w: b.w, d: b.d, h: b.h, st: r.storeys, fh: r.fh || 3.2, style: "house", wall: k ? k.hex : 0xb9ae98, glass: 0x46505a, roof: "gable", uniform: true, over: o.list, paint: o.paint,
        houseMode: brick ? "brick" : "wood", trim: 0xd8d5ce, v: { bay: 3.4, par: o.par, vbits: 32, houseMode: brick ? "brick" : "wood", trim: 0xd8d5ce } });
      // (its windows as city/metro.js panesOn puts them on a copy)
      const q = CBZ.facadeOpenings.panes ? CBZ.facadeOpenings.panes(b) : null, f = B[B.length - 1], c = function (v) { return Math.max(0, Math.min(255, Math.round(v * 2.55))); };
      f.real = true; if (q) { f.v.sides = [q[1], q[3], q[0], q[2]]; f.glass = (c(q[4]) << 16) | (c(q[5]) << 8) | c(q[6]); f.v.door = q[10] >= 0 ? [2, 0, 3, 1][q[10]] : -1; if (q[12] > 2) f.fh = q[12]; }
    }
    // (a shell's copy wears the shell's own colours, a metro house's the metro's: MF_RAW in metro_fabric.js)
    const G = new THREE.Group(); G.position.set(-dx, y - 0.12, P.far === "2" ? -30 : 0); W.scene.add(G);
    for (const raw of [true, false]) {
      const L = B.filter(function (b) { return !!b.uniform === raw; }); if (!L.length) continue;
      const M = CBZ.metroFabric.build({ bldgs: L, districts: [{}], blocks: [], stations: [], key: "lab" }, { far: false });
      for (const m of M.meshes) if (m) { if (raw) m.material = CBZ.metroFabric.fadeMaterial("near", { raw: true, ready: { value: 1 } }); G.add(m); }
      this.farTris = (this.farTris || 0) + M.stats.triangles;
    }
    if (P.far !== "2") W.scene.traverse(function (o) { if (/^home-/.test(o.name)) o.visible = false; });
  },
  metro: function (holder, rows, x, st, tier, mode, i) {
    const HM = CBZ.metroHomes; HM.registerGrammar();
    const h = function (s) { return CBZ.hash01(x, 0, s); };
    const rec = { type: "house", x: x, z: 0, w: 11.5 + 2 * h(1), d: 9.5 + 1.5 * h(2), rot: 0, st: st, h: st * 3.2, roof: h(3) < 0.5 ? "gable" : "hip", roofCol: [0x4a4744, 0x5b4a3e, 0x3c4147][(h(5) * 3) | 0], kind: "house-" + mode, dist: 0 };
    const P1 = { bldgs: [rec], districts: [{}] };
    const S = CBZ.metroFabric.houseSpec(P1, 0);
    if (S.mode !== mode) S.mode = mode;
    const toShell = { pt: function (lx, lz) { return [lx - S.body.cx, lz]; }, dir: function (a, b) { return [a, b]; } };
    const b = CBZ.cityMakeBuilding(holder, S.px, S.pz, S.body.hw * 2, rec.d, st, S.wall, 1, { stairs: false, house: true, openRoof: false, dress: { style: "metrohouse", house: S, toShell: toShell } });
    if (CBZ.cityFlushPools) CBZ.cityFlushPools();
    const c = this.count(holder);
    rows.push({ rec: rec, style: "metrohouse", worn: b.dressStyle, storeys: st, tier: S.mode + " " + S.kind, w: +(S.body.hw * 2).toFixed(1), d: +rec.d.toFixed(1), garage: false, draws: c[0], tris: c[1], shellDraws: c[0], shellTris: c[1], yard: false });
  },
  count: function (root) {
    let d = 0, t = 0;
    root.traverse(function (o) {
      if (!o.isMesh || !o.visible || !o.geometry || !o.geometry.attributes.position) return;
      const k = o.isInstancedMesh ? o.count : 1; if (!k) return;
      d++; t += (o.geometry._cbzHalf ? o.geometry._cbzHalf : o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * k;
    });
    return [d, t];
  },
  // dump=2: triangles by the line of the grammar, of the parts and of the yard that asked for them
  trace: function () {
    const by = this.by = new Map(), HP = CBZ.HOUSE_PARTS, ID = CBZ.islandDressing, begin = HP.begin, build = ID.build;
    const who = function (re, n) { const L = (new Error().stack || "").split("\n").filter(function (l) { return re.test(l); }).map(function (l) { return l.replace(/^.*\/([a-z_]+)\.js[^:]*:(\d+).*$/, "$1:$2"); }); return L.slice(-3).join(" < ") || "?"; };
    const add = function (k, t) { by.set(k, (by.get(k) || 0) + t); };
    HP.begin = function (ctx, F) {
      const H = begin.call(HP, ctx, F), M = H.mesh; if (!M) return H;
      for (const f of ["poly", "tube"]) { const was = M[f]; M[f] = function () { const n = M.count(), r = was.apply(M, arguments), t = M.count() - n; if (t > 0 && f === "poly" || t > 0) add(who(/facades\/|house_yard/), t); return r; }; }
      for (const f of ["fb", "ab"]) { const was = H[f]; H[f] = function () { add("box " + who(/facades\/|house_yard/), 12); return was.apply(H, arguments); }; }
      return H;
    };
    ID.build = function (o) {
      const K = build.call(ID, o);
      if (K && K.A) for (const k in K.A) { const a = K.A[k].p, push = Array.prototype.push; a.push = function () { add("yard " + who(/house_yard|house_skin/), arguments.length / 9); return push.apply(a, arguments); }; }
      return K;
    };
  },
  // dump=1: what the triangles are
  names: function (root) {
    const by = {};
    root.traverse(function (o) { if (!o.isMesh || !o.visible || !o.geometry.attributes.position) return; const k = o.isInstancedMesh ? o.count : 1; if (!k) return;
      const m = o.material, n = (o.name || "-") + (m && m.color && !m.vertexColors ? "#" + m.color.getHexString() : ""), q = by[n] || (by[n] = [0, 0]); q[0]++; q[1] += (o.geometry._cbzHalf ? o.geometry._cbzHalf : o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * k; });
    return Object.keys(by).sort(function (a, b) { return by[b][1] - by[a][1]; }).slice(0, 24).map(function (k) { return k + " " + by[k].join("/"); }).join(", ");
  },
  probe: function (W, P) {
    const self = this; if (P.dump) this.rows.forEach(function (r, i) { r.names = (r.names || "") + self.names(W.scene.getObjectByName("home-" + i)); });
    const R = this.rows, bad = R.filter(function (r) { return r.worn !== r.style; });
    if (this.by) R[0].names = (R[0].names || "") + "\n" + Array.from(this.by).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 60).map(function (e) { return "      " + Math.round(e[1]) + "  " + e[0]; }).join("\n");
    return { ok: !bad.length, summary: (this.farTris ? (this.said || "") + " far copies " + this.farTris + " triangles; " : "") + R.map(function (r) { return r.style + " " + r.storeys + "st " + r.tier + " " + r.w + "x" + r.d + ": shell " + r.shellDraws + "/" + r.shellTris + ", lot " + r.draws + "/" + r.tris + (r.over ? " (far: " + r.over + ")" : "") + (r.names ? "\n      " + r.names + "\n" : ""); }).join("; "), data: { rows: R.map(function (r) { return Object.assign({}, r, { b: null, rec: null }); }) } };
  },
});
