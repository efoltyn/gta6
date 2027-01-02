/* ============================================================
   city/homes.js — CBZ.homes: WHAT CAN BE BUILT ON YOUR OWN LAND.

   A plot of land had five things to build: a cabin, a block, two towers and
   a villa, each in the middle, each the moment it was paid. Here every
   grammar the game's own streets are built of (city/facades/*) is a house
   you can order: which one, how many floors, how big, in what colours,
   which way it looks and where on the lot it stands.

   LOOKING (systems/buildmode.js drives it). The house you are looking at
   stands on your lot full size: it is the real one, built by the same
   builder (10-100 ms), with nothing solid in it. H.look(spec).
   ORDERING. H.order(plot, spec): paid from the pocket, then the bank.
   BUILDING. The real house is built at once and kept out of the world; a
   crew comes, and its own geometry goes up course by course, cut at the
   height they have got to (class Rise). At the end the real one is put in
   its place: doors, rooms, stairs, beds, glass that breaks.
   STANDING. A house of yours is a house like any other: a home to sleep in,
   a thing charges and trucks bring down (CBZ.structure.extraLots). When it
   has come down and is carted off its ground is free.
   THE BOOK. What stands where is in the plot's own record (city/plots.js
   data.homes), sold or not: a sold lot keeps its house and is worth it.
   Rows: { id, k, x, z, s, st, sz, v, p, c } = which, where from the lot's
   middle, the side its door is on, storeys, size, look, how far it has got,
   what it cost.
   ============================================================ */
(function (C) {
  "use strict";
  const T = window.THREE, P = C && C.cityPlots;
  if (!C || !T || !P || C.homes) return;
  const g = C.game, PHONE = C.deviceClass === "phone";
  const H = C.homes = {};
  const safe = (f, d) => { try { return f(); } catch (e) { console.warn("[homes]", e); return d; } };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
  const note = (m, s) => { if (C.city && C.city.note) C.city.note(m, s || 3); };
  const arena = () => (C.city && C.city.arena) || null, rootOf = () => { const A = arena(); return A && A.root; };
  const NX = [0, 0, -1, 1], NZ = [-1, 1, 0, 0];

  /* ---- 1. THE CATALOGUE -------------------------------------------------------
     group, name, [front, depth], [least, most, usual storeys], dollars a square
     metre of floor, what it wears, its colours, and what else (fh: a storey's
     height). `flats`: a block with a lift. */
  const BRICK = [0x9a5440, 0x8c4a3c, 0xa86a50, 0x7a4a40], PALE = [0xe8e4d8, 0xd9ccae, 0xdfe0da, 0xc9d2cf, 0xe4d6bb], WOOD = [0x8a5a36, 0x9a6b42, 0x74583f, 0x5a4638],
    PAINT = [0x7c9298, 0xa9b7a4, 0xc9b48e, 0xb98a7a, 0x8a90a8, 0xd8cfa8], EARTH = [0xc79a6c, 0xb98a63, 0xc7ab84, 0xd9b48c], SAND = [0xe4d6bb, 0xeadfc8, 0xe0c39a, 0xe8d8c8];
  const dark = (h, k) => (((h >> 16) * k) << 16) | ((((h >> 8) & 255) * k) << 8) | ((h & 255) * k), ROOF = [null, 0x3f454b, 0x7a4a38, 0x4f6258, 0x8a8478, 0x5a3a34];
  const own = (style, design) => (hex, v) => { const q = { style, design, body: hex }; if (style === "chalet") { if (design !== "chalet") q.footCol = hex; if (design !== "farm") { q.upCol = hex; q.beam = dark(hex, 0.72); } } if (style !== "romanvilla" && style !== "hacienda" && style !== "terracevilla" && ROOF[v]) q.roof = ROOF[v]; return q; }, plain = (style) => () => ({ style });
  const L = {
    trailer: ["Small", "Trailer", [14, 5], [1, 1, 1], 45, plain("trailer"), [0xd9d4c4, 0xa9b7b4, 0xc9b48e, 0x8fa0a8]],
    cabin: ["Small", "Log cabin", [9, 8], [1, 2, 1], 120, own("chalet", "lodge"), WOOD],
    ranch: ["Small", "Ranch house", [16, 11], [1, 2, 1], 110, plain("ranch"), [0xc9b48e, 0xb9a98a, 0x9fb0a8, 0xd8cdb8]],
    adobe: ["Small", "Adobe", [13, 11], [1, 3, 1], 115, plain("adobe"), EARTH],
    brickhouse: ["Small", "Brick house", [13, 11], [1, 3, 2], 125, plain("brickhouse"), BRICK],
    queenanne: ["Small", "Painted lady", [13, 12], [1, 3, 2], 135, plain("queenanne"), PAINT],
    machiya: ["Small", "Machiya", [11, 12], [1, 3, 2], 150, plain("machiya"), [0x5a4638, 0x4a3a30, 0x6b5442]],
    farm: ["Small", "Stone farmhouse", [16, 12], [1, 3, 2], 145, own("chalet", "farm"), [0x9b9484, 0x8a8478, 0xa79c88]],
    beach: ["Small", "Shingle cottage", [13, 11], [1, 2, 2], 150, own("grandvictorian", "shingle"), [0x9b9486, 0x8a8a80, 0xa99c84]],

    lodge: ["Country", "Mountain lodge", [16, 12], [1, 3, 2], 165, own("chalet", "lodge"), WOOD],
    chalet: ["Country", "Chalet", [16, 13], [2, 3, 2], 170, own("chalet", "chalet"), WOOD],
    spanish: ["Country", "Spanish villa", [17, 13], [1, 3, 2], 180, plain("spanish"), SAND],
    pueblo: ["Country", "Pueblo", [18, 14], [1, 3, 2], 150, own("hacienda", "pueblo"), EARTH],
    hacienda: ["Country", "Hacienda", [18, 14], [1, 2, 1], 170, own("hacienda", "territorial"), EARTH],
    belvedere: ["Country", "Italian villa", [17, 13], [1, 3, 2], 210, own("romanvilla", "belvedere"), PALE],
    palladian: ["Country", "Palladian villa", [19, 14], [1, 3, 2], 230, own("romanvilla", "palladian"), PALE],
    plantation: ["Country", "Columned mansion", [18, 13], [2, 3, 2], 200, plain("plantation"), PALE],
    shingle: ["Country", "Shingle mansion", [19, 14], [2, 3, 2], 200, own("grandvictorian", "shingle"), [0x9b9486, 0x8a8a80, 0xa99c84]],

    manor: ["Town", "Manor house", [18, 12], [2, 4, 2], 190, plain("manor"), [0xb7a98c, 0x9a5a48, 0xc8bda4]],
    georgian: ["Town", "Georgian", [18, 12], [2, 3, 2], 190, own("georgian", "georgian"), BRICK],
    federal: ["Town", "Federal", [17, 12], [2, 3, 2], 190, own("georgian", "federal"), PALE],
    empire: ["Town", "Second Empire", [15, 13], [2, 3, 2], 200, own("georgian", "empire"), BRICK],
    italianate: ["Town", "Italianate", [15, 13], [2, 3, 2], 195, own("georgian", "italianate"), [0xcdb48c, 0xd9ccae, 0xb08a6a]],
    greekrev: ["Town", "Greek Revival", [15, 12], [1, 4, 2], 185, plain("greekrev"), PALE],
    victorian: ["Town", "Tall Victorian", [13, 12], [2, 4, 3], 175, plain("victorian"), [0x8a4a3c, 0x7c9298, 0x6a5a78, 0x5f7a6a]],
    gqueen: ["Town", "Queen Anne mansion", [16, 13], [2, 3, 2], 205, own("grandvictorian", "queenanne"), PAINT],
    romanesque: ["Town", "Romanesque", [16, 13], [2, 3, 2], 215, own("grandvictorian", "romanesque"), [0xa0604a, 0x8a5a48, 0x9b8a78]],

    desertmod: ["Modern", "Desert modern", [17, 12], [1, 3, 1], 180, plain("desertmod"), [0xd8cbb4, 0xe6e0d2, 0xc4a888]],
    techhouse: ["Modern", "Steel and glass", [16, 12], [1, 3, 2], 220, plain("techhouse"), [0xd8d8d4, 0x8a9094, 0x4a4e52]],
    pavilion: ["Modern", "Glass pavilion", [20, 13], [1, 2, 1], 240, own("terracevilla", "pavilion"), [0xe8e6de, 0xd8d2c4], { fh: 3.6 }],
    terraces: ["Modern", "Terraced villa", [20, 14], [2, 3, 3], 250, own("terracevilla", "terraces"), [0xe8e6de, 0xd8d2c4], { fh: 3.4 }],
    prairie: ["Modern", "Prairie house", [20, 13], [1, 3, 2], 220, own("terracevilla", "prairie"), [0xb08a5a, 0x9a5a48, 0xc8b48c], { fh: 3.3 }],
    barns: ["Modern", "Black barns", [20, 12], [1, 2, 2], 210, own("terracevilla", "barns"), [0x4a4038, 0x33302e, 0x6b5a48], { fh: 3.4 }],
    executive: ["Modern", "Presidential villa", [20, 14], [2, 3, 2], 260, plain("executive"), [0xd8cfbd, 0xe4e0d4], { fh: 3.4 }],

    walkup: ["Blocks", "Brick flats", [20, 16], [3, 9, 5], 60, plain("walkup"), BRICK, { flats: true }],
    deco: ["Blocks", "Art deco tower", [26, 24], [8, 36, 24], 62, plain("artdeco"), [0xb4c7cd, 0xc9bda4, 0xa89a88], { flats: true }],
    glass: ["Blocks", "Glass tower", [26, 23], [6, 36, 16], 70, plain("terracetower"), [0x648394, 0x7a8a90, 0x4f6a78], { flats: true, glassKind: "reflective" }],
    ziggurat: ["Blocks", "Stepped tower", [26, 24], [12, 30, 18], 62, plain("ziggurat"), [0xb9a98c, 0x9a8a78], { flats: true }],
    gothic: ["Blocks", "Gothic tower", [26, 24], [18, 36, 26], 68, plain("neogothic"), [0xc9c2b0, 0xa89f8c], { flats: true }],
    sunburst: ["Blocks", "Sunburst tower", [26, 24], [14, 36, 24], 68, plain("sunburst"), [0xb8bcc0, 0xa8a090], { flats: true }],
    postmodern: ["Blocks", "Postmodern tower", [26, 24], [14, 32, 20], 65, plain("postmodern"), [0xc8a090, 0x9aa8b0], { flats: true }],
    braced: ["Blocks", "Braced tower", [28, 26], [20, 36, 30], 70, plain("megabrace"), [0x3a4046, 0x6a7278], { flats: true }],
  };
  const SIZES = [["Compact", 0.85], ["Standard", 1], ["Grand", 1.2]];
  const LOOKS = 6;
  const CAT = {};
  for (const k in L) { const q = L[k], u = q[7] || {}; CAT[k] = { k, group: q[0], name: q[1], wd: q[2], st: q[3], rate: q[4], wear: q[5], hues: q[6], fh: u.fh || 3.2, flats: !!u.flats, glassKind: u.glassKind || null }; }
  H.catalog = CAT;
  H.groups = ["Small", "Country", "Town", "Modern", "Blocks"].map((name) => ({ name, keys: Object.keys(CAT).filter((k) => CAT[k].group === name) }));
  // a spec, made whole: whatever is missing is the usual one
  H.spec = function (q) {
    const S = CAT[q && q.k]; if (!S) return null;
    return { k: S.k, st: clamp((q.st == null ? S.st[2] : q.st) | 0, S.st[0], S.st[1]), sz: clamp(q.sz == null ? 1 : q.sz | 0, 0, 2), v: (((q.v | 0) % LOOKS) + LOOKS) % LOOKS, s: q.s & 3, x: +q.x || 0, z: +q.z || 0 };
  };
  // its front and its depth
  H.foot = function (q) { const S = CAT[q.k], f = SIZES[q.sz][1], n = S.k === "trailer"; return { w: Math.round(S.wd[0] * f), d: n ? S.wd[1] : Math.round(S.wd[1] * f) }; };
  // the ground it takes, on the lot (from the lot's middle), its porch and its steps with it: they are measured on the
  // house itself, the first time it is looked at
  const REACH = new Map(), form = (q) => [q.k, q.st, q.sz, q.v, q.s].join();
  H.area = function (q, m) { const F = H.foot(q), t = q.s > 1, w = (t ? F.d : F.w) / 2 + (m || 0), d = (t ? F.w : F.d) / 2 + (m || 0), r = REACH.get(form(q)) || [0, 0, 0, 0]; return { minX: q.x - w - r[0], maxX: q.x + w + r[1], minZ: q.z - d - r[2], maxZ: q.z + d + r[3] }; };
  function reach(e) {
    const b = [0, 0, 0, 0], v = new T.Vector3(), w = e.w / 2, d = e.d / 2;
    for (const it of e.job.objs || []) { it.o.updateMatrixWorld(true); it.o.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || !o.geometry || !o.geometry.attributes.position) return; const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (!(v.y < 2.3)) continue; const x = v.x - e.x, z = v.z - e.z; if (-x - w > b[0]) b[0] = -x - w; if (x - w > b[1]) b[1] = x - w; if (-z - d > b[2]) b[2] = -z - d; if (z - d > b[3]) b[3] = z - d; }
    }); }
    REACH.set(form(e.q), b.map((n) => Math.min(8, Math.round(n * 10) / 10)));
  }
  H.price = function (q) { const S = CAT[q.k], F = H.foot(q), a = F.w * F.d; return Math.round((a * 30 + a * q.st * S.rate * (1 + Math.max(0, q.st - 8) * 0.008)) / 100) * 100; };
  H.label = function (q) { return CAT[q.k].name; };
  H.line = function (q) { const F = H.foot(q); return CAT[q.k].name + ", " + q.st + (q.st === 1 ? " floor, " : " floors, ") + F.w + " by " + F.d + " m"; };
  H.sizeName = (q) => SIZES[q.sz][0];
  // how long it is in building, in seconds
  H.secs = function (q) { return clamp(28 + H.price(q) / 900, 36, 240); };

  /* ---- 2. ONE HOUSE, RAISED ---------------------------------------------------
     `look`: only to be looked at. Everything the builder registers is in one job
     (core/citystream.js streamOwnJob) and leaves with it. */
  let serial = 0;
  function raise(q, x, z, land, look) {
    const S = CAT[q.k], F = H.foot(q), root = rootOf(); if (!S || !root || !C.cityMakeBuilding || !C.streamOwnJob) return null;
    const t = q.s > 1, w = t ? F.d : F.w, d = t ? F.w : F.d, hex = S.hues[q.v % S.hues.length], rich = S.rate >= 180 ? 1 : S.rate >= 130 ? 0.7 : 0.45;
    const lot = { cx: x, cz: z, w: w + 4, d: d + 4, kind: S.flats ? "residence" : "home", wealth: rich, i: 9000 + (++serial), j: 0, building: null, _deedLot: land || null, homeOf: q.id || null };
    const e = { q, x, z, w, d, S, lot, b: null, job: null, land };
    e.job = C.streamOwnJob({ minX: x - w / 2 - 6, maxX: x + w / 2 + 6, minZ: z - d / 2 - 6, maxZ: z + d / 2 + 6 }, function () {
      const o = { facade: S.flats ? "office" : "house", house: !S.flats, stairs: S.flats, fh: S.fh, dress: S.wear(hex, q.v), seedAt: [101.5 + q.v * 37, 57.5 + q.v * 53] };
      if (S.glassKind) o.glassKind = S.glassKind;
      if (!S.flats && C.cityHouse && C.cityHouse.backDoor) { const bd = safe(() => C.cityHouse.backDoor(w, d, q.st, q.s, x, z, S.fh, lot)); if (bd) o.backDoor = bd; }
      const b = e.b = C.cityMakeBuilding(root, x, z, w, d, q.st, hex, q.s, o); if (!b) return;
      const L = root.userData.shells; if (L && L[L.length - 1] === b) L.pop(); if (look) return;             // (on no map till it stands: finish)
      b.ownFar = true;                                                                                   // (it is itself however far off you stand: no copy of it, city/metro.js)
      b.name = S.name; b.side = q.s; lot.building = b;
      const D = b.localDoor; b.door = D ? { x: x + D.x, z: z + D.z, nx: D.nx, nz: D.nz } : { x: x + NX[q.s] * (w / 2 - 1.6), z: z + NZ[q.s] * (d / 2 - 1.6), nx: -NX[q.s], nz: -NZ[q.s] };
      const cost = H.price(q), beds = clamp(Math.round(w * d * q.st / 60), 1, S.flats ? 6 : 8);
      if (!S.flats) b.home = { id: "built:" + (q.id || serial), name: S.name, price: cost, tier: clamp(1 + Math.floor(cost / 30000), 1, 5), listed: false, owned: !!mine(land), door: b.door, floorY: 0, beds, sqft: Math.round(w * d * q.st * 10.76), blurb: H.line(q) + "." };
      e.beds = beds;
      if (!S.flats) safe(() => C.cityHouse && C.cityHouse.furnish(b, lot));
      else safe(() => {
        const A = arena(); C.cityLiftPick && C.cityLiftPick(b); C.cityLiftBuild && C.cityLiftBuild(lot); (A.elevatorLots || (A.elevatorLots = [])).push(lot);
        for (let f = 0; f < q.st; f++) C.cityFurnishApartment && C.cityFurnishApartment(b, f * (b.FH || 3.2), ((x | 0) + 3 * (z | 0)) ^ (f * 7));
      });
    }, look ? "home looked at" : "home");
    if (!e.b) { if (e.job) C.streamOwnFree(e.job); return null; }
    if (!REACH.has(form(q))) reach(e);
    if (look) {                                                                                        // nothing of it is solid, nobody's eyes stop at it
      if (e.job.cols && e.job.cols.length && C.colliderRemoveMany) C.colliderRemoveMany(e.job.cols); e.job.cols = [];
      const F2 = new Set(e.job.plats || []); if (F2.size && C.platforms) { let n = 0; for (const p of C.platforms) if (!F2.has(p)) C.platforms[n++] = p; C.platforms.length = n; } e.job.plats = [];
    }
    return e;
  }
  // everybody who was told of it forgets it, and it is gone
  function fell(e) {
    const b = e.b, S = C.structure, lot = e.lot; if (!b) return; e.b = null;
    const R = rootOf(), L = R && R.userData.shells, n = L ? L.indexOf(b) : -1; if (n >= 0) L.splice(n, 1);
    safe(() => S && S.forgetLot && S.forgetLot(lot)); if (S && S.extraLots) { const i = S.extraLots.indexOf(lot); if (i >= 0) S.extraLots.splice(i, 1); }
    const A = arena(), EL = A && A.elevatorLots; if (EL) { const i = EL.indexOf(lot); if (i >= 0) EL.splice(i, 1); }
    safe(() => C.collapse && C.collapse.forget && C.collapse.forget(b)); safe(() => C.fitoutForget && C.fitoutForget(b));
    const all = C.cityDoorsGet ? C.cityDoorsGet() : null; for (const dr of b.doors || []) { dr.demolished = true; if (all) { const i = all.indexOf(dr); if (i >= 0) all.splice(i, 1); } }
    if (g.cityHome && g.cityHome.lot === lot) { g.cityHome = null; g.citySpawnPoint = null; }
    safe(() => C.streamOwnFree(e.job)); e.job = null;
  }

  /* ---- 3. GOING UP --------------------------------------------------------------
     The house's own drawing, cut off level at a height. A piece's triangles are put
     in the order of their tops: those under the cut are one range of one draw; the
     ones the cut goes through are cut, corner by corner, into a small piece of
     their own. What is hung in many (window frames, balusters) comes one by one, as
     the wall reaches its top. Same materials, no shader of its own. */
  const _v = new T.Vector3(), _m = new T.Matrix4();
  function Rise(job) {
    const self = this; this.g = new T.Group(); this.g.name = "home going up"; this.g.userData.dynamic = true; this.parts = []; this.box = new T.Box3(); this.y = -1; this.tris = 0;
    const walk = function (o) {
      if (!o.visible) return;
      if (o.isLOD) { if (o.levels[0]) walk(o.levels[0].object); return; }
      if (o.isMesh && !o.isSkinnedMesh && !o.isBatchedMesh && o.geometry && o.geometry.attributes.position) self.take(o);
      for (const c of o.children) walk(c);
    };
    for (const it of job.objs) { it.o.updateMatrixWorld(true); walk(it.o); }
  }
  Rise.prototype.take = function (o) {
    const G = o.geometry, pos = G.attributes.position, M = o.matrixWorld, mats = Array.isArray(o.material) ? o.material : null;
    if (!mats && (!o.material || o.material.visible === false)) return;
    if (o.isInstancedMesh) {
      const n = o.count; if (!n) return; if (!G.boundingBox) G.computeBoundingBox();
      const hi = new Float32Array(n), ord = [], bb = new T.Box3();
      for (let i = 0; i < n; i++) { o.getMatrixAt(i, _m); _m.premultiply(M); bb.copy(G.boundingBox).applyMatrix4(_m); hi[i] = bb.isEmpty() || !isFinite(bb.max.y) ? 1e9 : bb.max.y; if (hi[i] < 1e8 && bb.max.x - bb.min.x > 0.001) this.box.union(bb); ord.push(i); }
      ord.sort((a, b) => hi[a] - hi[b]);
      let geo = G; const per = Object.keys(G.attributes).filter((k) => G.attributes[k].isInstancedBufferAttribute);
      if (per.length) {
        geo = new T.BufferGeometry(); for (const k in G.attributes) geo.setAttribute(k, G.attributes[k].clone()); if (G.index) geo.setIndex(G.index.clone()); for (const q of G.groups) geo.addGroup(q.start, q.count, q.materialIndex);
        for (const k of per) { const a = G.attributes[k], z = a.itemSize, B = geo.attributes[k]; for (let i = 0; i < n && i < a.count; i++) for (let c = 0; c < z; c++) B.array[i * z + c] = a.array[ord[i] * z + c]; }
      }
      const I = new T.InstancedMesh(geo, o.material, n); if (o.instanceColor) I.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      for (let i = 0; i < n; i++) { o.getMatrixAt(ord[i], _m); I.setMatrixAt(i, _m); if (o.instanceColor) for (let c = 0; c < 3; c++) I.instanceColor.array[i * 3 + c] = o.instanceColor.getComponent(ord[i], c); }
      I.matrixAutoUpdate = false; I.matrix.copy(M); I.castShadow = o.castShadow; I.receiveShadow = o.receiveShadow; I.renderOrder = o.renderOrder; I.frustumCulled = false; I.count = 0; I.visible = false;
      this.g.add(I); this.parts.push({ m: I, hi: Float32Array.from(ord, (i) => hi[i]), own: geo !== G }); return;
    }
    const idx = G.index, total = idx ? idx.count : pos.count, gs = mats ? G.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];
    const ys = new Float32Array(pos.count); for (let i = 0; i < pos.count; i++) { _v.fromBufferAttribute(pos, i).applyMatrix4(M); ys[i] = _v.y; if (isFinite(_v.y)) this.box.expandByPoint(_v); }
    const r0 = isFinite(G.drawRange.start) ? G.drawRange.start : 0, r1 = Math.min(total, G.drawRange.count === Infinity ? total : r0 + G.drawRange.count);
    for (const q of gs) {
      const mat = mats ? mats[q.materialIndex] : o.material; if (!mat || mat.visible === false) continue;
      const a0 = Math.max(r0, q.start), a1 = Math.min(r1, q.start + q.count), n = Math.floor((a1 - a0) / 3); if (n <= 0) continue;
      const at = (t, c) => idx ? idx.getX(a0 + t * 3 + c) : a0 + t * 3 + c, hi = new Float32Array(n), ord = new Uint32Array(n);
      for (let t = 0; t < n; t++) { hi[t] = Math.max(ys[at(t, 0)], ys[at(t, 1)], ys[at(t, 2)]); if (!(hi[t] === hi[t])) hi[t] = 1e9; ord[t] = t; }
      const S = Array.from(ord).sort((a, b) => hi[a] - hi[b]), I = new Uint32Array(n * 3); for (let t = 0; t < n; t++) for (let c = 0; c < 3; c++) I[t * 3 + c] = at(S[t], c);
      const geo = new T.BufferGeometry(), names = []; for (const k in G.attributes) { const a = G.attributes[k]; if (a.isInstancedBufferAttribute) continue; geo.setAttribute(k, a.isInterleavedBufferAttribute ? flat(a) : a.clone()); names.push(k); }
      geo.setIndex(new T.BufferAttribute(I, 1)); geo.boundingSphere = G.boundingSphere ? G.boundingSphere.clone() : null;
      const mk = (ge) => { const m = new T.Mesh(ge, mat); m.matrixAutoUpdate = false; m.matrix.copy(M); m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.renderOrder = o.renderOrder; m.visible = false; if (o.customDepthMaterial) m.customDepthMaterial = o.customDepthMaterial; return m; };
      const m = mk(geo), sorted = Float32Array.from(S, (i) => hi[i]), lo = new Float32Array(n); for (let t = 0; t < n; t++) lo[t] = Math.min(ys[I[t * 3]], ys[I[t * 3 + 1]], ys[I[t * 3 + 2]]);
      const cg = new T.BufferGeometry(), cut = mk(cg); cut.frustumCulled = false; this.g.add(m, cut); this.tris += n;
      this.parts.push({ m, cut, cg, cap: 0, I, ys, lo, hi: sorted, n, names, src: names.map((k) => geo.attributes[k]), own: true });
    }
  };
  function flat(a) { const z = a.itemSize, F = new Float32Array(a.count * z); for (let i = 0; i < a.count; i++) for (let c = 0; c < z; c++) F[i * z + c] = a.getComponent(i, c); return new T.BufferAttribute(F, z); }
  const upto = (hi, y) => { let a = 0, b = hi.length; while (a < b) { const m = (a + b) >> 1; if (hi[m] <= y) a = m + 1; else b = m; } return a; };
  Rise.prototype.to = function (y) {
    if (y === this.y) return; this.y = y;
    for (const p of this.parts) {
      const n = upto(p.hi, y);
      if (p.m.isInstancedMesh) { p.m.count = n; p.m.visible = n > 0; continue; }
      p.m.geometry.setDrawRange(0, n * 3); p.m.visible = n > 0;
      const L = []; for (let t = n; t < p.n; t++) if (p.lo[t] < y && p.hi[t] < 1e8) L.push(t);
      p.cut.visible = L.length > 0; if (!L.length) continue;
      if (L.length * 6 > p.cap) {
        p.cap = Math.ceil(L.length * 6 * 1.5); p.cg.dispose(); const cg = p.cg = p.cut.geometry = new T.BufferGeometry();
        p.names.forEach((k, i) => { const a = new T.BufferAttribute(new Float32Array(p.cap * p.src[i].itemSize), p.src[i].itemSize); a.setUsage(T.DynamicDrawUsage); cg.setAttribute(k, a); });
      }
      const out = p.names.map((k) => p.cg.attributes[k]); let w = 0;
      const put = function (a, b, f) { for (let i = 0; i < out.length; i++) { const s = p.src[i], z = s.itemSize, A = out[i].array; for (let c = 0; c < z; c++) { const u = s.getComponent(a, c); A[w * z + c] = f ? u + (s.getComponent(b, c) - u) * f : u; } } w++; };
      for (const t of L) {
        const V = [p.I[t * 3], p.I[t * 3 + 1], p.I[t * 3 + 2]], Q = [];                              // [from, to, how far] round the part that is under the cut
        for (let c = 0; c < 3; c++) { const a = V[c], b = V[(c + 1) % 3], ya = p.ys[a], yb = p.ys[b]; if (ya <= y) Q.push([a, a, 0]); if ((ya <= y) !== (yb <= y)) Q.push([a, b, (y - ya) / (yb - ya)]); }
        for (let i = 1; i + 1 < Q.length; i++) for (const q of [Q[0], Q[i], Q[i + 1]]) put(q[0], q[1], q[2]);
      }
      for (const a of out) { a.clearUpdateRanges && a.clearUpdateRanges(); a.addUpdateRange && a.addUpdateRange(0, w * a.itemSize); a.needsUpdate = true; } p.cg.setDrawRange(0, w);
    }
  };
  Rise.prototype.free = function () { if (this.g.parent) this.g.parent.remove(this.g); for (const p of this.parts) { if (p.own) p.m.geometry.dispose(); if (p.cg) p.cg.dispose(); if (p.m.isInstancedMesh) p.m.dispose(); } this.parts = []; };
  H.Rise = Rise;

  /* ---- 4. THE SITE ----------------------------------------------------------------
     Scaffold round what is going up, a lift of it at a time, a mixer and a barrow,
     and three people in hard hats who walk from one side to the next and work.
     Nobody at work, nothing goes up. */
  const LIFT = 2, BAY = 2.4, DEEP = 1.2;
  function openSite(e) {
    const root = rootOf(), R = e.rise = new Rise(e.job), G = e.site = new T.Group(); G.name = "building site"; G.userData.dynamic = true;
    C.streamOwnPark(e.job); rooms(e, true, true); root.add(R.g); root.add(G);
    const B = R.box; e.top = Math.max(2, B.max.y); e.rings = []; e.men = []; e.away = 0;
    // (the ring stands clear of porches and steps; a tower's walls only)
    const m = 0.85 + DEEP / 2; e.ring = { x0: Math.min(B.min.x, e.x - e.w / 2) - m, x1: Math.max(B.max.x, e.x + e.w / 2) + m, z0: Math.min(B.min.z, e.z - e.d / 2) - m, z1: Math.max(B.max.z, e.z + e.d / 2) + m };
    const r = e.ring, s = e.q.s, u = (a, f) => ({ x: NX[s] ? (NX[s] > 0 ? r.x1 : r.x0) + NX[s] * f : (r.x0 + r.x1) / 2 + a, z: NZ[s] ? (NZ[s] > 0 ? r.z1 : r.z0) + NZ[s] * f : (r.z0 + r.z1) / 2 + a }), yaw = Math.atan2(NX[s], NZ[s]);
    if (C.propLOD) for (const [name, a, f, t, o] of [["mixer", -3.2, 1.6, 0.6, {}], ["barrow", -1.4, 1.9, 2.2, {}], ["rebar", 3.2, 1.7, 0, { l: 4 }]]) { const q = u(a, f), L = safe(() => C.propLOD(G, name, o, q.x, 0, q.z, yaw + t, 90)); if (L && C.unseen) { L.visible = false; C.unseen(L, () => { L.visible = true; }); } }
    e.col = null;
  }
  function ringAt(e, j) {
    const G = new T.Group(), r = e.ring; G.position.y = 0;
    for (let s = 0; s < 4; s++) {
      const hz = s < 2, sg = s % 2 ? 1 : -1, len = hz ? r.x1 - r.x0 + DEEP : r.z1 - r.z0 - DEEP, turn = hz ? (sg > 0 ? 0 : Math.PI) : sg * Math.PI / 2;
      let bays = Math.max(1, Math.floor(len / BAY)); const bw = len / bays; let t = -len / 2;
      while (bays > 0) {
        const n = Math.min(4, bays), c = t + n * bw / 2, x = hz ? (r.x0 + r.x1) / 2 + c : sg > 0 ? r.x1 : r.x0, z = hz ? (sg > 0 ? r.z1 : r.z0) : (r.z0 + r.z1) / 2 + c; bays -= n; t += n * bw;
        safe(() => C.propLOD(G, "scaffold", { bays: n, bay: Math.round(bw * 100) / 100, lifts: 1, lift: LIFT, d: DEEP, net: 0, n: s & 1 }, x, j * LIFT, z, turn, 60));
      }
    }
    return G;
  }
  /* A LIFT OF IT GOES UP OUT OF THE ONE UNDER IT and comes down into it again, and in a tower the lowest follow up the same way: no piece
     is there or gone from one picture to the next. The first is set down while nobody looks; if he stands there and watches, it comes
     up after a while. Where nobody sees a lift move it is where it belongs at once.
     W: what has the scaffold (a house in building, or one of LEFT); from `low` up to, not with, `up` is wanted. -> how many lifts stand */
  const LEFT = [];
  function scaffold(W, dt, low, up, far) {
    const L = W.rings, r = W.ring; W.ask = (W.ask || 0) - dt; const look = W.ask <= 0; if (look) W.ask = 0.4;
    const still = (j) => !!L[j] && L[j].position.y === 0;
    for (let j = low; j < up; j++) if (!L[j]) {
      if (j > low && !still(j - 1)) break;
      const R = L[j] = ringAt(W, j); R.position.y = far > 150 ? 0 : L[j - 1] ? -LIFT : j ? 0 : -LIFT - 1.25; R.wait = j ? 0 : 6; W.site.add(R); R.updateMatrixWorld(true);
    }
    let n = 0;
    for (let j = 0; j < L.length; j++) {
      const R = L[j]; if (!R) continue; n++;
      const out = j >= up ? -LIFT : j < low ? LIFT : 0, y = R.position.y;
      if (y === out && !out || out < 0 && L[j + 1] || out > 0 && L[j - 1]) continue;             // (the topmost comes down first, the lowest goes up first)
      R.wait -= dt;
      if (look && (!C.unseen || C.unseen({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, y: j * LIFT + y, r: Math.hypot(r.x1 - r.x0 + DEEP, r.z1 - r.z0 + DEEP) / 2, h: LIFT * 2 }))) R.position.y = out;
      else if (!(R.wait > 0)) R.position.y = y < out ? Math.min(out, y + 0.9 * dt) : Math.max(out, y - 1.4 * dt);
      if (out && R.position.y === out) { W.site.remove(R); L[j] = null; n--; } else R.updateMatrixWorld(true);
    }
    return n;
  }
  /* THE BUILDERS TAKE THEIR THINGS AWAY: lift after lift, and what is left on the ground when nobody looks. Of a house that is called off
     the walls come down with it, as they went up. */
  function takeDown(dt) {
    const v = C.player && C.player.pos;
    for (let i = LEFT.length - 1; i >= 0; i--) {
      const D = LEFT[i], e = D.e, far = v ? Math.hypot(v.x - D.x, v.z - D.z) : 0; let low = D.rings.findIndex((R) => R); if (low < 0) low = 0;
      if (e && e.rise && (D.beat = (D.beat || 0) - dt) <= 0) { D.beat = 0.1; const y = Math.max(0, e.rise.y - 0.1 * Math.max(1, D.y / 7)); safe(() => e.rise.to(y)); if (e.col) e.col.y1 = y; }
      if (scaffold(D, dt, low, D.rings[low] ? low + 1 : low, far) > 1 || e && e.rise && e.rise.y > 0) continue;
      LEFT.splice(i, 1); const G = D.site, off = () => { if (G.parent) G.parent.remove(G); };
      if (e) { e.site = null; closeSite(e); fell(e); mark(e.land); }
      if (C.unseen) C.unseen(G, off); else off();
    }
  }
  function callOff(e) {
    if (!e.rise || !e.site) { gone(e); return; }
    dismiss(e); if (E.get(e.q.id) === e) E.delete(e.q.id); mark(e.land);
    LEFT.push({ e, site: e.site, rings: e.rings, ring: e.ring, x: e.x, z: e.z, y: e.rise.y });
  }
  function crew(e) {
    const A = arena(); if (!C.cityMakePed || !A) return;
    const rng = C.seedStream ? C.seedStream("home-crew-" + e.q.id + "-" + (e.shift = (e.shift | 0) + 1)) : Math.random, r = e.ring, out = [[r.x0 - 1.3, r.z0 - 1.3], [r.x1 + 1.3, r.z1 + 1.3], [r.x0 - 1.3, r.z1 + 1.3]];
    for (let i = 0; i < (PHONE ? 2 : 3); i++) {
      const p = safe(() => C.cityMakePed(out[i][0], out[i][1], rng, { job: "Construction worker", outfit: "construction", archetype: "worker", behavior: "wander", wealth: 0.3, aggr: 0.15 })); if (!p) continue;
      p._siteOf = e; p._keepFree = true; A.root.add(p.group); if (C.cityPeds.indexOf(p) < 0) C.cityPeds.push(p); e.men.push({ p, st: "go", t: 0, at: null });
    }
  }
  const live = (m) => m.p && !m.p.dead && !(m.p.ko > 0) && !m.p._freed;
  // where one of them works next: along one side of the ring, his face to the house
  function spot(e) {
    const r = e.ring, s = (Math.random() * 4) | 0, f = 0.12 + 0.76 * Math.random(), o = 1.15; return s < 2 ? { x: r.x0 + (r.x1 - r.x0) * f, z: s ? r.z1 + o : r.z0 - o, nx: 0, nz: s ? -1 : 1 } : { x: s === 2 ? r.x0 - o : r.x1 + o, z: r.z0 + (r.z1 - r.z0) * f, nx: s === 2 ? 1 : -1, nz: 0 };
  }
  function work(e, dt) {
    let hands = 0;
    for (const m of e.men) {
      if (!live(m)) continue; const p = m.p; hands++;
      if (p.rage || p.fear > 0.6 || p.state === "flee" || p.inCar) { m.st = "off"; m.t = 6; continue; }          // (shot at, he is somewhere else)
      m.t -= dt;
      if (m.st === "off") { hands--; if (m.t <= 0) m.st = "go", m.at = null; continue; }
      if (m.st === "go") {
        if (!m.at) { m.at = spot(e); m.t = 14; safe(() => C.setCharPose && C.setCharPose(p.char, "stand")); if (C.cityErrand) C.cityErrand.go(p, m.at.x, m.at.z); }
        if (Math.hypot(p.pos.x - m.at.x, p.pos.z - m.at.z) < 0.9 || m.t <= 0) { if (C.cityErrand) C.cityErrand.stand(p); p.group.rotation.y = Math.atan2(m.at.nx, m.at.nz); safe(() => C.setCharPose && C.setCharPose(p.char, "tend")); m.st = "work"; m.t = 5 + 7 * Math.random(); m.beat = 0; }
      } else {
        p.group.rotation.y = Math.atan2(m.at.nx, m.at.nz); m.beat -= dt;
        if (m.beat <= 0) { m.beat = 0.45 + 0.6 * Math.random(); const P0 = C.player && C.player.pos, k = P0 ? 1 - Math.hypot(P0.x - p.pos.x, P0.z - p.pos.z) / 45 : 0; if (k > 0 && C.sfx) C.sfx("rack", { volume: 0.35 * k, pitch: 1.2 + 0.5 * Math.random() }); }
        if (m.t <= 0) { m.st = "go"; m.at = null; }
      }
    }
    return hands;
  }
  function dismiss(e) {
    for (const m of e.men || []) { const p = m.p; p._siteOf = null; if (!live(m)) continue; safe(() => C.setCharPose && C.setCharPose(p.char, "stand")); if (C.cityErrand && C.cityErrand.free) safe(() => C.cityErrand.free(p)); if (C.leave && C.leave.go) safe(() => C.leave.go(p, { tag: "home crew", remove: C.cityUnpostNpc })); }
    e.men = [];
  }
  function closeSite(e) {
    dismiss(e); if (e.rise) { e.rise.free(); e.rise = null; } if (e.col) { C.colliderRemoveMany && C.colliderRemoveMany([e.col]); e.col = null; }
    if (e.site) { if (e.site.parent) e.site.parent.remove(e.site); e.site = null; } e.rings = [];
  }
  const inside = (e, m) => { const v = C.player && C.player.pos; return !!v && Math.abs(v.x - e.x) < e.w / 2 + m && Math.abs(v.z - e.z) < e.d / 2 + m && (v.y || 0) < 3; };
  function tickSite(e, dt) {
    const v = C.player && C.player.pos, far = v ? Math.hypot(v.x - e.x, v.z - e.z) : 0, q = e.q;
    let go = true;
    if (e.mine && far < 170) {
      if (!e.men.length && (e.away -= dt) <= 0) crew(e);
      const n = work(e, dt); if (e.men.length && !e.men.some(live)) { dismiss(e); e.away = 40; note("The builders are dead. Another crew takes a while.", 4); }
      go = n > 0;
    }
    if (go && q.p < 0.05 && inside(e, 1)) { go = false; if ((e.say = (e.say || 0) - dt) <= 0) { e.say = 6; note("Step off the site, they want to start.", 2.5); } }
    if (go) q.p = Math.min(1, q.p + dt / H.secs(q));
    // the scaffold: a lift ahead of the wall, and down again when it is done
    const Y = q.p < 0.04 ? 0.02 * q.p / 0.04 : 0.02 + (e.top - 0.02) * Math.min(1, (q.p - 0.04) / 0.88), most = Math.max(1, Math.ceil((e.top - 1.2) / LIFT)), up = q.p < 0.93 ? Math.min(most, Math.floor((Y + 0.7) / LIFT) + 1) : 1, low = most > 6 ? Math.max(0, Math.min(most, Math.floor((Y + 0.7) / LIFT) + 1) - 4) : 0;
    if (far < 420) scaffold(e, dt, low, Math.max(low + 1, up), far);
    e.beat = (e.beat || 0) - dt; if (e.beat > 0 && q.p < 1) return; e.beat = far < 90 ? (PHONE ? 0.2 : 0.1) : far < 300 ? 0.5 : 2;
    e.rise.to(Y);
    // its walls are solid as high as they are
    if (Y > 0.5) { if (!e.col) { e.col = { minX: e.x - e.w / 2, maxX: e.x + e.w / 2, minZ: e.z - e.d / 2, maxZ: e.z + e.d / 2, y0: 0, y1: Y }; C.colliderAddMany ? C.colliderAddMany([e.col]) : C.colliders.push(e.col); } e.col.y1 = Y; }
    if (q.p >= 1) finish(e, true);
  }

  // whose keys fit
  function keys(e) { if (!e.b) return; if (e.b.home) e.b.home.owned = !!e.mine; for (const dr of e.b.doors || []) { dr._ownerLock = !!e.mine; dr._ownerLot = e.mine ? e.lot : null; } }
  // the lot is sold or bought with what stands on it
  P.onChange(function (c) { if (!c || !c.plot || !/^(buy|sell|load)$/.test(c.type)) return; for (const e of E.values()) if (e.land === c.plot.lot) { e.mine = c.type !== "sell"; if (!e.mine && e.men && e.men.length) dismiss(e); if (e.q.p >= 1) keys(e); } });
  // ---- it stands
  function finish(e, fresh) {
    if (fresh && e.site) { LEFT.push({ site: e.site, rings: e.rings, ring: e.ring, x: e.x, z: e.z }); e.site = null; }
    closeSite(e); if (e.job && e.job.state === "parked") { C.streamOwnUnpark(e.job); rooms(e, false); }
    const R = rootOf(); if (R) (R.userData.shells || (R.userData.shells = [])).push(e.b);
    e.q.p = 1; e.lot.building = e.b; const S = C.structure; if (S && S.extraLots && S.extraLots.indexOf(e.lot) < 0) S.extraLots.push(e.lot); C.markCollidersDirty && C.markCollidersDirty();
    keys(e);
    // (another player's: shut to you, unless you break it down or run with him)
    if (!e.mine) for (const dr of e.b.doors || []) if (dr && !dr.inner) { const was = dr._playerLock; dr._playerLock = (d) => !(d || dr)._kicked && (C.netLand && C.netLand.held.has(lotId(e.land)) ? C.netLand.shut(e.land) : !!(was && was(d))); }
    mark(e.land);
    if (fresh && e.mine) { note("Your " + e.S.name.toLowerCase() + " is finished.", 4); if (C.phoneNotify) safe(() => C.phoneNotify({ app: "zillow", from: "The builders", text: H.line(e.q) + ". Finished. The door is open to you.", priority: 1 })); P.save(); }
    if (C.cityHomeRetry && !g.cityHome) safe(() => C.cityHomeRetry());
  }
  /* A LOT WITH A HOUSE ON IT IS A HOUSE: the deed, the phone and the bank read the biggest one that is finished */
  function mark(land) {
    if (!land) return; const Z = C.cityZillow, rec = Z && Z.listingForLot && arena() && arena().realty ? Z.listingForLot(land) : null, L = entries(land).filter((e) => e.q.p >= 1 && e.b && !e.ruin && e.b.home).sort((a, b) => b.w * b.d * b.q.st - a.w * a.d * a.q.st), M = L[0] || null, any = M || entries(land).filter((e) => e.q.p >= 1 && e.b && !e.ruin)[0] || null;
    land._homeLot = M ? M.lot : null; land._raised = any ? any.b : null; if (land.survey) { if (any) land.survey.building = any.b; else delete land.survey.building; }
    if (rec && (rec.category === "land" || rec._built)) { rec._built = !!M; rec.category = M ? "residence" : "land"; rec.beds = M ? M.beds : 0; if (M) { rec.storeys = M.q.st; rec.homeTier = M.b.home.tier; } else rec.storeys = 0; }
    if (C.frontier && C.frontier.signs) C.frontier.signs.forEach((f) => safe(f));
  }

  /* ---- 5. THE BOOK ------------------------------------------------------------------ */
  const E = new Map();                                       // row id -> the house as it stands
  const lotId = (lot) => "plot:" + Math.round(lot.cx) + "," + Math.round(lot.cz);
  const entries = (land) => Array.from(E.values()).filter((e) => e.land === land);
  const rowsOf = (lot) => { const D = P.dataOf(lotId(lot), true); return D.homes || (D.homes = []); };
  function mine(lot) { return !!(lot && C.cityOwnsLot && C.cityOwnsLot(lot)); }
  H.of = (lot) => { const D = P.dataOf(lotId(lot)); return (D && D.homes) || []; };
  H.entry = (id) => E.get(id) || null;
  H.standing = () => Array.from(E.values());
  H.at = function (x, z, m) { for (const e of E.values()) if (!e.ruin && Math.abs(x - e.x) < e.w / 2 + (m || 0) && Math.abs(z - e.z) < e.d / 2 + (m || 0)) return e; return null; };
  // what the houses on a lot add to its price
  H.worth = function (lot) {
    const t = performance.now(), had = lot._worth; if (had && t - had.t < 900) return had.n;
    let n = 0; for (const q of H.of(lot)) n += (q.c || 0) * 0.85 * (q.p >= 1 ? 1 : 0.3 + 0.5 * q.p);
    // (whoever asks: the walls are in the price he pays as they are in the price he gets)
    const id = lotId(lot); if (C.pieces) C.pieces.forEach((p) => { if (!p.alive || !p.grid || p.grid.id !== id) return; const d = p.defRef || (C.building && C.building.defFor(p.kind, p.grid)); if (d && d.price) n += d.price * 0.6; });
    n = Math.round(n); lot._worth = { t, n }; return n;
  };
  const cross = (a, b) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
  // is this ground (in the world) under a house of the lot
  H.blocks = function (plot, r) { for (const q of H.of(plot.lot)) { const a = H.area(q, 0.15), x = plot.center.x, z = plot.center.z; if (cross(r, { minX: x + a.minX, maxX: x + a.maxX, minZ: z + a.minZ, maxZ: z + a.maxZ })) return q; } return null; };
  /* can it stand there: on the lot, clear of the other houses, of the lair's ramp and of what has been put up */
  H.check = function (plot, q) {
    if (!plot || !q) return { ok: false, why: "Not your land" };
    if (!REACH.has(form(q))) { const e = raise(q, plot.center.x, plot.center.z, null, true); if (e) fell(e); }
    if (!plot.cleared && !plot.lot.demolished) return { ok: false, why: "Something stands here already" };
    const a = H.area(q, 0.6), r = plot.rect, c = plot.center, W = { minX: c.x + a.minX, maxX: c.x + a.maxX, minZ: c.z + a.minZ, maxZ: c.z + a.maxZ };
    if (W.maxX - W.minX > r.maxX - r.minX || W.maxZ - W.minZ > r.maxZ - r.minZ) return { ok: false, why: "Too big for this lot" };
    if (W.minX < r.minX || W.maxX > r.maxX || W.minZ < r.minZ || W.maxZ > r.maxZ) return { ok: false, why: "Over the boundary" };
    if (H.blocks(plot, W)) return { ok: false, why: "Too close to the other house" };
    if (C.cityProjects && C.cityProjects.reserved(plot, W)) return { ok: false, why: "Keep the lair's ramp clear" };
    for (const e of E.values()) if (e.ruin && e.land === plot.lot && cross(W, { minX: e.x - e.w / 2, maxX: e.x + e.w / 2, minZ: e.z - e.d / 2, maxZ: e.z + e.d / 2 })) return { ok: false, why: "The rubble is still there" };
    const K = C.compoundKit; for (const p of (K && K.piecesOn && safe(() => K.piecesOn(plot), [])) || []) if (p.alive && p.pos.x > W.minX && p.pos.x < W.maxX && p.pos.z > W.minZ && p.pos.z < W.maxZ) return { ok: false, why: "Clear what stands there first" };
    return { ok: true, why: null };
  };
  // where on the lot, if they look at (x, z): on whole metres, and inside
  H.settle = function (plot, q, x, z) {
    const a = H.area(Object.assign({}, q, { x: 0, z: 0 }), 0.6), r = plot.rect, c = plot.center, fit = (v, lo, hi) => lo > hi ? 0 : clamp(Math.round(v), Math.ceil(lo), Math.floor(hi));
    q.x = fit(x - c.x, r.minX - c.x - a.minX, r.maxX - c.x - a.maxX); q.z = fit(z - c.z, r.minZ - c.z - a.minZ, r.maxZ - c.z - a.maxZ); return q;
  };
  // the side that looks at the road
  H.streetSide = function (plot) { const l = plot.lot; return l.survey ? l.survey.side : l.side != null ? l.side : [0, 3, 1, 2][plot.front.side]; };
  const pay = (n) => { const K = C.compoundKit; return K && K.canAfford ? K.canAfford(n) && (K.charge(n), true) : g.cash >= n && (g.cash -= n, true); };
  H.order = function (plot, spec, free) {
    const q = H.spec(spec); if (!plot || !q) return { ok: false, msg: "Not your land." }; q.x = Math.round(q.x * 2) / 2; q.z = Math.round(q.z * 2) / 2;
    const k = H.check(plot, q); if (!k.ok) return { ok: false, msg: k.why + "." };
    const cost = H.price(q); if (!free && !pay(cost)) return { ok: false, msg: "You need " + usd(cost) + "." }; plot.lot._worth = null;
    q.id = (Date.now().toString(36) + ((Math.random() * 1296) | 0).toString(36)); q.p = 0; q.c = cost;
    rowsOf(plot.lot).push(q); P.save(); C.cityHudDirty && C.cityHudDirty(); stand(plot.lot, q, true); if (H.onOrder) H.onOrder(plot, q);
    return { ok: true, msg: "The builders are on their way. " + H.line(q) + ".", q };
  };
  H.lotOf = (id) => lotOfId(id);
  // another player's crew, or a bomb he saw go off: his house comes down here too (net/netland.js). false: it is not standing here
  H.fall = function (id) { const e = E.get(id); if (!e) return false; if (e.ruin || e.lot.demolished) return true; if (e.rise || !e.b) return false; const S = C.structure; return !!safe(() => S.forceCollapse(e.lot, { by: "contractor", controlled: true })); };
  function strike(lot, id) { lot._worth = null; const R = rowsOf(lot), i = R.findIndex((q) => q.id === id); if (i >= 0) R.splice(i, 1); P.save(); }
  // the builders are called off, or it is taken down: with charges once it stands (city/plots.js has the crew)
  H.raze = function (plot, id) {
    const e = E.get(id); if (!e) return { ok: false, msg: "Nothing there." };
    if (e.q.p < 1) { const back = Math.round(e.q.c * (0.9 - 0.7 * e.q.p)); strike(e.land, id); if (e.mine) { g.cash += back; C.cityHudDirty && C.cityHudDirty(); } callOff(e); if (H.onRaze) H.onRaze(plot, id); return { ok: true, msg: "The builders are called off. " + usd(back) + " back." }; }
    return P.demolishLot(plot, e.lot, e.b) ? { ok: true, msg: "" } : { ok: false, msg: "" };
  };
  function gone(e) { closeSite(e); const land = e.land; if (E.get(e.q.id) === e) E.delete(e.q.id); fell(e); mark(land); }
  /* put a row of the book into the world */
  function stand(lot, q, fresh) {
    if (E.has(q.id) || !CAT[q.k]) return null;
    const e = raise(q, lot.cx + q.x, lot.cz + q.z, lot, false); if (!e) return null; e.mine = mine(lot); E.set(q.id, e);
    if (q.p >= 1) finish(e, false); else openSite(e); return e;
  }
  // rows not standing yet, the nearest first, one in a while
  let lots = null, lotsN = 0;
  function lotOfId(id) {
    const Z = C.cityZillow, A = arena(), L = A && A.realty ? A.realty.listings : null; if (!L) return null;
    if (!lots || lotsN !== L.length) { lots = new Map(); lotsN = L.length; for (const r of L) lots.set(lotId(r.lot), r.lot); } return lots.get(id) || null;
  }
  let sweepT = 0;
  function sweep() {
    const v = C.player && C.player.pos; if (!v || !arena()) return; if (!P.ready || !P.ready()) return;
    // (from as far as one sees a house: in the air over a wide screen that is further than the 1300 m a street needs)
    const see = C.sight && C.sightTo ? Math.max(1300, Math.min(C.sight().reach, C.sightTo(8))) : 1300;
    let best = null, bd = 1e9; const all = P.records(), have = new Set();
    for (const id in all) {
      const D = all[id].data; if (!D) continue; const lot = lotOfId(id); if (!lot) continue; carryOver(lot, D);
      for (const q of D.homes || []) { have.add(q.id); const e = E.get(q.id), d = q.h ? 0 : Math.hypot(lot.cx + q.x - v.x, lot.cz + q.z - v.z) - 60 * q.st; if (e) { if (d > see + 400 && !e.rise && !e.ruin && (!C.unseen || C.unseen({ x: e.x, z: e.z, r: Math.hypot(e.w, e.d) / 2, h: 4 * q.st + 4 }))) gone(e); continue; } if (d < bd) { bd = d; best = [lot, q]; } }
    }
    for (const e of Array.from(E.values())) if (!e.ruin && !have.has(e.q.id)) callOff(e);                    // (struck from the book: somebody else's order, over the net)
    if (best && bd < see) stand(best[0], best[1]);
  }
  // the old book: one plan number a lot, in the middle
  const OLD = ["cabin", ["walkup", 6], ["deco", 24], "terraces", ["glass", 16]];
  function carryOver(lot, D) {
    let k = D.project; const F = C.frontier, i = F && lot.survey ? F.plots.indexOf(lot.survey) : -1;
    if (k == null && i >= 0 && F.data && F.data.deeds && Number.isInteger(F.data.deeds[i])) k = F.data.deeds[i];
    if (k == null || !OLD[k]) return; delete D.project; if (i >= 0 && F.data && F.data.deeds) { delete F.data.deeds[i]; if (F.save) safe(() => F.save()); }
    const o = OLD[k], q = H.spec({ k: Array.isArray(o) ? o[0] : o, st: Array.isArray(o) ? o[1] : undefined, s: lot.survey ? lot.survey.side : lot.side || 0 }); q.id = "old" + i + lotId(lot).slice(5); q.p = 1; q.c = H.price(q); (D.homes || (D.homes = [])).push(q); P.save();
  }

  /* ---- 6. LOOKING AT ONE -------------------------------------------------------------- */
  let look = null;
  // (the lit rooms behind its panes are not its own things: they stay where it was raised. Put out while it is looked at.)
  const rooms = (e, off, all) => safe(() => C.cityInteriorGlowHideBox && C.cityInteriorGlowHideBox(e.x - e.w / 2 - 4, e.x + e.w / 2 + 4, -3, 150, e.z - e.d / 2 - 4, e.z + e.d / 2 + 4, off, all));        // (4 m: a bay stands out before the wall)
  function unlook() { if (look) { rooms(look.e, false); fell(look.e); look = null; } }
  H.look = function (plot, q) {
    if (!plot || !q) { unlook(); return null; }
    const x = plot.center.x + q.x, z = plot.center.z + q.z, k = form(q);
    if (!look || look.k !== k || look.plot !== plot) { unlook(); const n = C.cityInteriorGlowSeq ? C.cityInteriorGlowSeq() : 0, e = raise(q, x, z, null, true); if (!e) return null; rooms(e, true); look = { e, k, plot, x, z, lit: C.cityInteriorGlowSince ? C.cityInteriorGlowSince(n) : [] }; }
    else if (x !== look.x || z !== look.z) {
      const dx = x - look.x, dz = z - look.z; look.x = x; look.z = z;
      for (const it of look.e.job.objs || []) { it.o.position.x += dx; it.o.position.z += dz; it.o.updateMatrix(); it.o.updateMatrixWorld(true); }
      if (look.lit.length) C.cityInteriorGlowTurn(look.lit, { pt: (a, b) => [a + dx, b + dz], dir: (a, b) => [a, b] });       // (a bay's lit pane is in a pool of the city's)
    }
    return look.e;
  };
  H.looking = () => !!look;

  /* ---- 7. THE LOT'S OWN POST: what is on it, and taking it down --------------------- */
  P.addPanelSection(function (plot) {
    if (!plot || !plot.lot) return null; const rows = [];
    if (plot.cleared || plot.lot.demolished) rows.push({ text: "", buttons: [{ label: "Build here", onClick: () => { if (C.buildMode && C.buildMode.open) C.buildMode.open(plot); } }] });
    for (const q of H.of(plot.lot)) rows.push({ text: "", buttons: [{ label: (q.p < 1 ? "Call off the " : "Demolish the ") + H.label(q).toLowerCase(), onClick: () => { const r = H.raze(plot, q.id); return r.msg || ""; } }] });
    return rows.length ? { title: "Building", rows } : null;
  });

  /* ---- 8. THE TICK ---------------------------------------------------------------------- */
  let world = null, paced = null;
  C.onUpdate(46.4, function (dt) {
    if (!g || g.mode !== "city" || g.state !== "playing") return;
    const A = arena(); if (!A) return;
    if (A !== world) { H.reset(world && world !== A); world = A; }
    // (he slept, or rode the coach: the hours that passed were hours of work. core/daynight.js advanceClock)
    const pace = C.paceTime ? C.paceTime() : 0, jump = paced == null ? 0 : pace - paced - (dt || 0) / (C.PACE_DAY_SECONDS || 150); paced = pace;
    if (jump > 0.004) H.skip(jump * 24 * (C.hourSeconds ? C.hourSeconds() : 120));
    dt = Math.min(0.25, dt || 0.016);
    for (const e of Array.from(E.values())) {
      if (e.ruin) { e.ruin -= dt; if (e.ruin <= 0) { safe(() => C.cityDemolition && C.cityDemolition.forget && C.cityDemolition.forget(e.lot)); gone(e); } continue; }
      if (e.rise) { tickSite(e, dt); continue; }
      if (e.lot.demolished) {                                    // it has come down
        e.ruin = 75; e.lot._plotHold = true; strike(e.land, e.q.id); if (H.onRaze) H.onRaze(null, e.q.id, e.land); mark(e.land);
        if (e.mine) note("Your " + e.S.name.toLowerCase() + " is down. The ground is free when the rubble is gone.", 4);
      } else if (g.cityHome && g.cityHome.lot === e.lot) e.q.h = 1; else if (e.q.h) delete e.q.h;
    }
    if (LEFT.length) takeDown(dt);
    sweepT -= dt; if (sweepT <= 0) { sweepT = 0.35; safe(sweep); }
  });
  H.skip = function (sec) { for (const e of E.values()) if (e.ruin) e.ruin = Math.max(0.01, e.ruin - sec); else if (e.rise) e.q.p = Math.min(0.999, e.q.p + sec / H.secs(e.q)); };
  H.reset = function (worldGone) { if (!worldGone) unlook(); look = null; for (const D of LEFT.splice(0)) { if (D.site.parent) D.site.parent.remove(D.site); if (D.e) safe(() => { if (D.e.rise) D.e.rise.free(); D.e.rise = null; if (!worldGone) { closeSite(D.e); fell(D.e); } }); } for (const e of Array.from(E.values())) { if (worldGone) { e.men = []; if (e.rise) safe(() => e.rise.free()); } else safe(() => { closeSite(e); fell(e); }); } E.clear(); lots = null; };

  /* ---- 9. IN WORDS ------------------------------------------------------------------------
     "build me a two storey hacienda", "I want a big log cabin here", "a glass tower, 20 floors". -> a spec or null */
  const NUM = { one: 1, a: 1, single: 1, two: 2, double: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20, thirty: 30 };
  const NAMES = [["trailer", /\b(trailer|caravan|mobile home)\b/], ["cabin", /\b(log )?cabin\b/], ["ranch", /\b(ranch( ?house)?|bungalow)\b/], ["adobe", /\badobe\b/], ["farm", /\b(stone )?(farm ?house|cottage)\b/], ["brickhouse", /\bbrick (house|home)\b/],
    ["gqueen", /\bqueen anne\b/], ["queenanne", /\bpainted lady\b/], ["machiya", /\b(machiya|japanese)\b/], ["beach", /\b(beach house|shingle cottage)\b/], ["lodge", /\b(mountain )?lodge\b/], ["chalet", /\bchalet\b/], ["spanish", /\bspanish\b/], ["pueblo", /\bpueblo\b/],
    ["hacienda", /\bhacienda\b/], ["palladian", /\bpalladian\b/], ["belvedere", /\b(italian|roman|tuscan)\b.*\b(villa|house)\b/], ["plantation", /\b(columned|colonial|with columns)\b/], ["shingle", /\bshingle\b/], ["manor", /\bmanor\b/], ["georgian", /\bgeorgian\b/], ["federal", /\bfederal\b/],
    ["empire", /\b(second empire|empire|mansard)\b/], ["italianate", /\bitalianate\b/], ["greekrev", /\bgreek\b/], ["victorian", /\bvictorian\b/], ["romanesque", /\bromanesque\b/], ["desertmod", /\bdesert (modern|house)\b/], ["glass", /\bglass (tower|skyscraper)\b/], ["pavilion", /\b(glass )?pavilion\b/],
    ["techhouse", /\b(steel|glass) (and (steel|glass) )?(house|home)\b/], ["terraces", /\b(terraced|modern) (villa|mansion)\b/], ["prairie", /\bprairie\b/], ["barns", /\b(black )?barns?\b/], ["executive", /\bexecutive\b/], ["ziggurat", /\b(ziggurat|stepped tower)\b/], ["gothic", /\bgothic\b/], ["sunburst", /\bsunburst\b/],
    ["postmodern", /\bpost ?modern\b/], ["braced", /\bbraced\b/], ["deco", /\b(art deco|deco|skyscraper)\b/], ["walkup", /\b(flats|apartments?|apartment (block|building)|tenement)\b/], ["desertmod", /\bmodern (house|home)\b/], ["terraces", /\b(villa)\b/], ["georgian", /\bmansion\b/], ["glass", /\btower\b/], ["brickhouse", /\b(house|home)\b/]];
  H.read = function (text) {
    const t = " " + String(text || "").toLowerCase().replace(/[^a-z0-9.' -]/g, " ").replace(/\s+/g, " ") + " "; let k = null; for (const [n, re] of NAMES) if (re.test(t)) { k = n; break; } if (!k) return null;
    const m = t.match(/\b(\d+|one|two|double|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty|single)[ -](floors?|storeys?|stor(?:y|ies)|levels?)\b/), q = { k }; if (m) q.st = NUM[m[1]] || +m[1];
    if (/\b(small|little|tiny|compact)\b/.test(t)) q.sz = 0; else if (/\b(big|large|huge|grand|biggest|massive)\b/.test(t)) q.sz = 2; return H.spec(q);
  };

  /* said on a lot of his (city/sayline.js): "build me a two storey hacienda with a 3 m brick wall all round and razor
     wire", "a stone wall at the back", "make the wall 4 metres", "how much for a log cabin here", "take the wall down",
     "tear the house down", "call off the builders". A country's border is not his yard: that is an order (city/borders). */
  const DO = /\b(build|put (?:up|me|a|an|some)|erect|raise|construct|set up)\b/, WISH = /\b(i want|i'd like|i would like|give me|make me|let's have|i need|all (?:a)?round|here)\b/, DOWN = /\b(?:tear|take|knock|pull|bring|blow)\b.*\bdown\b|\bdemolish\b|\bget rid of\b|\braze\b|\bbulldoze\b|\btear (?:up|out)\b/;
  const WALL = /\b(walls?|fenc(?:e|es|ed|ing)|palisade|stockade|railings?|barriers?|gabions?)\b/, TOP = /\b(razor|barbe?d|barb|concertina|electri\w*|live wires?|wire|spikes)\b/, COST = /\b(how much|what (?:does|would|will|is|'s)|price|cost)\b/;
  const wallsOn = (plot) => (safe(() => C.compoundKit.piecesOn(plot), []) || []).filter((p) => p.alive && C.walls && C.walls.is(p.kind));
  // the wall that stands is made into another: half of what the old one cost comes back, the full price when it only gets a new top
  function rewall(plot, W, all, dry) {
    const K = C.compoundKit, B = C.building, G = K.gridOf(plot), jobs = []; let cost = 0;
    for (const p of wallsOn(plot)) {
      const o = C.walls.of(p.kind), n = C.walls.clean({ mat: W.said.mat ? W.mat : o.mat, look: W.look || (W.said.mat ? "" : o.look), h: W.said.h ? W.h : o.h, top: W.top !== "none" ? W.top : W.bare ? "none" : o.top }), k = C.walls.kind(n); if (k === p.kind) continue;
      const same = n.mat === o.mat && n.h === o.h; cost += Math.max(0, C.walls.price(n) - C.walls.price(o) * (same ? 1 : 0.5)); jobs.push([p, k, n]);
    }
    cost = Math.round(cost); if (dry || !jobs.length) return { n: jobs.length, cost, is: jobs.length ? C.walls.name(jobs[0][2]) : "" }; if (!pay(cost)) return { n: 0, cost, poor: true };
    const gate = C.walls.gate(jobs[0][2]), me = C.netPid ? C.netPid() : null, put = (p, k) => { const c = p.gridPos, at = [c.gx, c.gy, c.gz, p.rot]; B.remove(p.id); return B.place(k, at[0], at[1], at[2], at[3], { ownerId: me, grid: G }); };
    for (const [p, k] of jobs) put(p, k);
    for (const p of K.piecesOn(plot)) if (p.alive && /^gate\./.test(p.kind) && p.kind !== gate) put(p, gate);
    P.save(); return { n: jobs.length, cost, is: C.walls.name(jobs[0][2]) };
  }
  // which side of the lot he means (0..3), none: all round
  function sideOf(t, plot) {
    const f = H.streetSide(plot); if (/\ball (?:a)?round|\baround|\bevery side|\bwhole (?:lot|plot|place|property)/.test(t)) return null;
    if (/\b(?:in front|(?:at|on|along|across) the (?:front|road|street))\b/.test(t)) return f; if (/\b(?:at|on|along|across|in) the (?:back|rear)\b|\bbehind\b/.test(t)) return (f + 2) % 4;
    if (!/\b(?:this side|right here|on my side)\b/.test(t)) return null; const r = plot.rect, p = C.player.pos, d = [[p.z - r.minZ, 0], [r.maxX - p.x, 1], [r.maxZ - p.z, 2], [p.x - r.minX, 3]].sort((a, b) => Math.abs(a[0]) - Math.abs(b[0])); return d[0][1];
  }
  // the nearest place to where he looks that will take it
  function place(plot, q) {
    const p = C.player.pos, y = C.cam ? C.cam.yaw : 0, a = H.area(Object.assign({}, q, { x: 0, z: 0 }), 0.6), far = Math.max(a.maxX - a.minX, a.maxZ - a.minZ) / 2 + 7, x0 = p.x - Math.sin(y) * far, z0 = p.z - Math.cos(y) * far, r = plot.rect; let why = null;
    H.settle(plot, q, x0, z0); let k = H.check(plot, q); if (k.ok) return k; why = k; const L = [];
    for (let x = r.minX; x <= r.maxX; x += 3) for (let z = r.minZ; z <= r.maxZ; z += 3) L.push([Math.hypot(x - x0, z - z0), x, z]); L.sort((m, n) => m[0] - n[0]);
    for (const c of L) { H.settle(plot, q, c[1], c[2]); k = H.check(plot, q); if (k.ok) return k; } return why;
  }
  H.hear = function (text, B) {
    const p = C.player, plot = p && p.pos && P.at ? P.at(p.pos.x, p.pos.z, 5) : null; if (!plot) return false;
    const t = " " + String(text || "").toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, " ").trim() + " ", say = (m) => { note(m, 4); return true; }; if (/\b(border|frontier|country)\b/.test(t)) return false;
    const near = wallsOn(plot), rows = H.of(plot.lot), houseWord = /\b(house|home|villa|mansion|cabin|building|tower|it)\b/;
    if (/\b(?:call off|cancel|stop|send away)\b.*\b(?:build\w*|site|work|house|men)\b/.test(t)) { const q = rows.find((r) => r.p < 1); return q ? say(H.raze(plot, q.id).msg) : false; }
    if (DOWN.test(t)) {
      if (WALL.test(t)) { if (!near.length) return false; const K = C.compoundKit; let back = 0, n = 0; for (const w of K.piecesOn(plot)) if (w.alive && (C.walls.is(w.kind) || /^gate\./.test(w.kind))) { back += K.refund(w) || 0; C.building.remove(w.id); n++; } P.save(); return say("The wall is down. " + usd(back) + " back."); }
      if (!rows.length || !(houseWord.test(t) || H.read(t))) return false; const w = H.read(t), q = (/\b(house|home|building|it)\b/.test(t) ? null : w && rows.find((r) => r.k === w.k)) || rows.slice().sort((a, b) => Math.hypot(a.x + plot.center.x - p.pos.x, a.z + plot.center.z - p.pos.z) - Math.hypot(b.x + plot.center.x - p.pos.x, b.z + plot.center.z - p.pos.z))[0];
      const r = H.raze(plot, q.id); if (r.msg) say(r.msg); return r.ok || !!r.msg;
    }
    const ask = !B && COST.test(t), alter = near.length && ((/\b(make (?!me|us)|change|turn|replace|swap|raise|higher|taller)/.test(t) && (WALL.test(t) || TOP.test(t))) || (/\b(put|add)\b/.test(t) && TOP.test(t) && !/\b(an?|another|new) [^,]*\b(walls?|fence|railing)\b/.test(t))) && !/\b(another|second|house|cabin|villa|mansion)\b/.test(t);
    if (!DO.test(t) && !(!B && WISH.test(t)) && !ask && !(alter && !B)) return false;
    // what is said of the wall and what of the house: "a brick house with a stone wall and razor wire"
    const wall = [], house = []; let on = false; for (const c of t.split(/ with | and |, ?|; ?/)) { on = WALL.test(c) || (TOP.test(c) && !H.read(c)) || (on && !H.read(c)); (on ? wall : house).push(c); }
    const ws = wall.join(" "), hs = house.join(" "), W = C.walls && ws ? C.walls.read(WALL.test(ws) ? ws : near.length ? "wall " + ws : "") : null, h = hs.trim() ? H.read(hs) : null, out = []; if (!W && !h) return false;
    if (h) {
      h.s = H.streetSide(plot); const k = place(plot, h); if (ask) out.push(H.line(h) + ": " + usd(H.price(h)) + (k.ok ? "" : ". " + k.why)); else { const r = k.ok ? H.order(plot, h) : { ok: false, msg: k.why + "." }; out.push(r.msg); if (!r.ok && !W) return say(r.msg); }
    }
    if (W) {
      W.bare = /\b(?:no|without|remove|off)\b.*\bwire\b/.test(t); if (near.length && !W.said.h && /\b(higher|taller|raise)\b/.test(t)) { const o = C.walls.of(near[0].kind), D = C.walls.MATS[W.said.mat ? W.mat : o.mat].H; W.h = D.find((v) => v > o.h) || D[D.length - 1]; W.said.h = true; }
      const K = C.compoundKit, side = sideOf(ws, plot), only = side == null ? null : (i) => i.rot === side, old = Object.assign({}, C.walls.pick);
      if (alter) { const r = rewall(plot, W, null, ask); out.push(r.poor ? "You need " + usd(r.cost) + "." : r.n ? r.is + ": " + usd(r.cost) : "The wall is that already."); }
      else {
        Object.assign(C.walls.pick, C.walls.clean(W)); const nm = C.walls.name(); let e = K.estimate("perimeter", plot, only);
        if (ask) out.push(nm + (side == null ? ", all round" : "") + ": " + usd(e.cost));
        else if (!e.count && near.length) { const r = rewall(plot, W, null); out.push(r.poor ? "You need " + usd(r.cost) + "." : r.n ? r.is + ": " + usd(r.cost) : "The wall is that already."); }
        else { const r = K.blueprint("perimeter", plot, only); out.push(r.ok ? nm + (side == null ? ", all round" : "") + ": " + usd(r.cost) + (/money/.test(r.reason || "") ? ". " + r.reason : "") : (r.reason || "It can't stand there") + "."); }
        if (ask) Object.assign(C.walls.pick, old);
      }
    }
    return say(out.join("  "));
  };
  // three sentences for the empty line, on ground of his
  H.words = function () {
    const p = C.player, plot = p && p.pos && P.at ? P.at(p.pos.x, p.pos.z, 3) : null; if (!plot) return null; const w = wallsOn(plot)[0], q = H.of(plot.lot), f = q.find((r) => r.p < 1), o = w && C.walls.of(w.kind);
    return [f ? "Call off the builders" : q.length ? "How much for a guest cabin here?" : "Build me a two storey hacienda", w ? (o.top === "none" ? "Put razor wire on the wall" : "Make the wall higher") : "A 3 m brick wall all round", w && o.mat !== "concrete" ? "Replace the wall with concrete" : "A log cabin with a stone wall at the front"];
  };
  if (C.sayLine && C.sayLine.hear) C.sayLine.hear((s, B) => H.hear(s, B && B.mine ? null : B));
})(window.CBZ);
