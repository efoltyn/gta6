/* ============================================================
   city/storegoods.js — A SHOP FLOOR THAT READS AS A SHOP.

   OWNER: "gun store having all the real guns for sale on shelves ... i dont
   want a store with a bunch of fake shit why should that even be built." And
   2026-09-27, the de-slop wave: "de-slopify every surface and prop ...
   furniture arranged like real people arrange rooms."

   WHAT THIS FILE REPLACED. The first cut of it stood three grey 2 m boxes a
   side and put TWO scaled-up item models on each board: a 22 cm apple, a
   burger the size of a loaf, round red and yellow blobs spaced a metre apart
   down the far walls of a 28 m hall whose middle was empty floor. From the
   door it read as a warehouse somebody had forgotten to stock. (And
   buildings.js's furnishShop, under it, had been painting rows of 22 cm
   coloured cubes on wall shelves whose own clearance gate never let a single
   one land. That dead code is deleted in the same wave.)

   WHAT A SHOP FLOOR IS, AND SO WHAT THIS FILE STANDS:
     - WALL BAYS down both side walls: a continuous run of 1.25 m sections on
       a perforated back panel, slotted uprights at every section, a base deck
       on a kick plate, four boards with a price channel on every lip and a
       header panel along the top. Full, not sparse.
     - GONDOLA AISLES through the middle: double-sided runs 1.6 m tall (you can
       see over them to the counter), end caps at both ends, broken by a cross
       aisle, and a clear main aisle from the door to the till.
     - A REACH-IN COOLER BANK where the trade sells drinks: black frame, glass
       doors with handles, lit interior, wire shelves, bottles and cans.
     - A COFFEE STATION at a gas station / corner store; a HOT FOOD WARMER on
       the counter where the trade sells hot food.
     - ONLY REAL, BUYABLE STOCK (2026-10-31; the owner: "I hate the gas
       stations when you put fake products. It should be empty shelves and
       then real assets, like an apple on the shelf that you can have in
       your inventory"). A board holds nothing or a catalog item from
       cityEcon.stockFor(kind), drawn with the model that item has in the
       hand, on the pavement and in the bag (CBZ.itemAssetBaked), at its
       real size: blocks of facings, two deep, flat things stacked, a price
       ticket per block; cold drinks and sandwiches in the cooler, hot food
       in the warmer, coffee at the station, the rest down the boards from
       eye level out. Every unit is buyable: [E] takes the front one off the
       shelf (in your hand until you pay at the counter or put it back; out
       of the door with it is a theft, through CBZ.shopFloor.till), and a
       bought unit leaves the shelf until the daily restock. The label atlas
       of unbuyable cereal boxes, cans and chip bags this file used to fill
       the boards with is deleted; a board the budget does not reach stands
       empty and clean.

   COST. Nothing here is eager: a store's fixtures and stock are built only
   for the few stores near you (MAX_LIVE), as ~2 merged fixture meshes + ONE
   InstancedMesh per product it sells (UNIT_BUDGET / TRI_BUDGET cap a
   store), with the fixtures solid (colliders pushed while live, removed
   after). The stock is drawn only inside SHOW_R. No lights: the ceiling fit-out
   (fitout_work.js) owns the troffers; these materials take the same night
   self-lit share the fit-out surfaces do, so a lit shop at night is lit.

   Everything is authored in BUILDING-LOCAL coordinates and parented to the
   shell's own group (a town's translated root included); world numbers are
   derived from the shell's matrixWorld (refreshWorld).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.onUpdate) return;
  const THREE = window.THREE;

  // Kinds a FLAGSHIP walk-in already owns end to end (gunstore.js's wall,
  // jewelry.js's cases, clothingstore.js's racks, pawnshop.js, the realtor's office,
  // modshop/carlot showrooms), the civic counters, the bar, the bank — and the
  // trap house, which is a gang's front room, not a shop with gondolas.
  const SKIP = {
    guns: 1, jewelry: 1, pawn: 1, clothing: 1, boutique: 1, realtor: 1,
    carlot: 1, chop: 1, casino: 1, bar: 1, bank: 1, cityhall: 1, raceway: 1,
    courthouse: 1, federal: 1, cityannex: 1, postoffice: 1, dmv: 1,
    library: 1, firestation: 1, drugs: 1,
    // a boarding house and a motel are rooms to let (city/lodging.js), not a shop floor
    lodging: 1, motel: 1,
    // the Coliseum Fight Club is a boxing gym (city/arena_fights.js), not a shop
    arena: 1,
  };

  const TOWN_SHELVED = { guns: 1, pawn: 1, clothing: 1, boutique: 1, jewelry: 1 };

  const isLow = !!(CBZ.lowPowerGPU || CBZ.deviceClass === "phone");
  /* A STORE STANDS WHILE ITS GLASS CAN SHOW IT (city/interiorlight.js THE VEIL): stocked before the painted room in its
     windows thins, unstocked when it is back. A phone built one, 28 m off, whole, and drew only the nearest one's goods from
     26 m: one saw the shelves fill up. Metres from the shell. */
  const VEIL = CBZ.roomVeil || { near: 26, far: 34 };
  const goal = function (b) { return !!(CBZ.roomIsGoal && CBZ.roomIsGoal(b)); };        // (the shop he is making for: city/interiorlight.js)
  const LIVE_R = VEIL.far + 10, SHOW_R = VEIL.far + 2;
  const MAX_LIVE = isLow ? 5 : 6;    // never more than this many stores standing at once
  const REACH = 2.6;                 // arm's length at the shelf
  // A STORE HAS A STOCK BUDGET, in units on the shelves and in the triangles
  // they cost (a phone draws this). Past it the boards left over stand EMPTY,
  // and the planner fills the eye-level boards first, so what goes bare is
  // the very top and the kick-plate deck, not the middle of an aisle.
  const UNIT_BUDGET = 2400;
  // 760k was the first cut: a gas station alone hit ~750k triangles, and with
  // three stores live on a strip that is a frame a phone cannot draw. With the
  // shelf LOD (half the round segments) 420k faces about as many units as the
  // old 760k did; phones and low-power GPUs target 110k.
  const TRI_BUDGET = isLow ? 110000 : 420000, FINE_BUDGET = isLow ? 170000 : 420000;

  /* ---- THE PLAN, PER TRADE ------------------------------------------------
     walls     which side walls get a run of bays (+1 / -1 on the tangent)
     wallStart how far in from the door wall the runs begin (the front corners
               keep the plant, the bin, the window display)
     lanes     gondola lanes PER SIDE of the main aisle
     cooler    reach-in cooler doors at the back of one wall run (0 = none)
     coffee    a coffee station at the front of the other run
     warmer    a hot-food case on the counter (roller-grill dogs, the slices) */
  const PROFILE = {
    store:       { walls: [-1, 1], wallStart: 3.4, lanes: 3, cooler: 5, coffee: false },
    gas:         { walls: [-1, 1], wallStart: 3.4, lanes: 3, cooler: 6, coffee: true, warmer: true },
    transit:     { walls: [-1, 1], wallStart: 3.4, lanes: 2, cooler: 4, coffee: true, warmer: true },
    // a diner is a dining room, not a grocery: no gondolas, no wall bays; one
    // drinks cooler at the back of a side wall by the counter (fromBack keeps
    // the bays nearest the counter) and the warmer on the counter. The room
    // itself (booths, tables, the kitchen line) is city/fitout_trades.js.
    food:        { walls: [1], wallStart: 6.0, lanes: 0, cooler: 4, coffee: false, warmer: true, maxBays: 3, fromBack: true },
    hardware:    { walls: [-1, 1], wallStart: 4.4, lanes: 3, cooler: 0, coffee: false },
    electronics: { walls: [-1, 1], wallStart: 3.4, lanes: 2, cooler: 0, coffee: false },
    // the chemist's front of shop: bays down the walls, two runs of gondola, a drinks case
    pharmacy:    { walls: [-1, 1], wallStart: 3.4, lanes: 2, cooler: 3, coffee: false },
    security:    { walls: [-1, 1], wallStart: 3.4, lanes: 2, cooler: 0, coffee: false },
    hospital:    { walls: [1], wallStart: 12.6, lanes: 0, cooler: 0, coffee: false },
    gym:         { walls: [1], wallStart: 10.6, lanes: 0, cooler: 3, coffee: false, maxBays: 5 },
    barber:      { walls: [1], wallStart: 8.2, lanes: 0, cooler: 0, coffee: false, maxBays: 3 },
    eyewear:     { walls: [-1, 1], wallStart: 1.6, lanes: 0, cooler: 0, coffee: false },
    shoes:       { walls: [-1, 1], wallStart: 1.6, lanes: 0, cooler: 0, coffee: false },
    arena:       { walls: [-1, 1], wallStart: 3.4, lanes: 2, cooler: 4, coffee: true, warmer: true },
    paintball:   { walls: [-1, 1], wallStart: 3.4, lanes: 2, cooler: 3, coffee: false },
    airfield:    { walls: [-1, 1], wallStart: 3.4, lanes: 2, cooler: 4, coffee: true },
    // the towns' small trades (TOWN_SHELVED): wall bays and one run of gondola, no cold case
    guns:        { walls: [-1, 1], wallStart: 3.4, lanes: 1, cooler: 0, coffee: false },
    pawn:        { walls: [-1, 1], wallStart: 3.4, lanes: 1, cooler: 0, coffee: false },
    clothing:    { walls: [-1, 1], wallStart: 3.4, lanes: 2, cooler: 0, coffee: false },
    boutique:    { walls: [-1, 1], wallStart: 3.4, lanes: 1, cooler: 0, coffee: false },
    jewelry:     { walls: [-1, 1], wallStart: 3.4, lanes: 1, cooler: 0, coffee: false },
  };
  const DEFAULT_PROFILE = PROFILE.store;

  // where the REAL catalog items stand, by what they are: the cold case, the
  // counter's hot case, the coffee station; everything else on the boards.
  // (Hot food and a poured coffee with no warmer / station to stand in are
  // not shelf goods: they stay on the counter's menu.)
  const COLD = { "Fresh Meat": 1, Steak: 1, Sausages: 1, "Fresh Fish": 1, Prawns: 1, Crab: 1, Soda: 1, "Energy Drink": 1, Water: 1, Milk: 1, Sandwich: 1,
    Beer: 1, "Six-Pack": 1, Eggs: 1, Cheese: 1 };
  const HOT = { Burger: 1, Hotdog: 1, "Pizza Slice": 1, Fries: 1, Taco: 1, Burrito: 1, "Fried Fish": 1 };
  const BREW = { Coffee: 1 };
  // made when you ask for it, in a bowl or on a plate: never stood on a shelf, only handed over the counter
  const MADE = { "Noodle Soup": 1, Chowder: 1, Fondue: 1, Milkshake: 1, Gelato: 1, Pancakes: 1, Supper: 1, Tea: 1 };
  // printed things stand with their front to you, as on a rack
  const FACE_OUT = { Magazine: 1, "Comic Book": 1, "Road Map": 1, Postcard: 1, "Seed Packet": 1, Paperback: 1, Hardcover: 1 };
  /* ---- FIXTURE DIMENSIONS (metres, above the finished floor) --------------- */
  const BAY = 1.25;                                     // one shelf section
  const WALL = { deep: 0.47, h: 2.2, top: 2.46, levels: [0.14, 0.56, 0.96, 1.50, 1.90] };
  const GOND = { half: 0.50, h: 1.60, levels: [0.14, 0.56, 0.96, 1.30], cap: 0.40 };
  const COOL = { deep: 0.82, h: 2.25, levels: [0.2, 0.56, 0.92, 1.28, 1.62] };
  /* THE FINE SHOPS: a wall of slim lit ledges over a cabinet, one thing beside the next, the way an optician and a shoe shop
     stand theirs. deep: the whole unit; sd: a ledge; pitch: from one thing to the next. */
  const FINE = {
    eyewear: { deep: 0.36, sd: 0.21, base: 0.70, h: 2.02, top: 2.3, levels: [0.78, 0.95, 1.12, 1.29, 1.46, 1.63, 1.80], pitch: 0.2, ledge: 0xf7f5f0, back: 0xe9e4da, cab: 0x7a5a40, frame: 0xb9a07a, table: { len: 1.9, wid: 0.84, top: 0.92 } },
    shoes: { deep: 0.42, sd: 0.27, base: 0.55, h: 2.06, top: 2.36, levels: [0.60, 0.88, 1.16, 1.44, 1.72], pitch: 0.36, one: true, ledge: 0xa9794c, back: 0xe6e3dc, cab: 0x2b2927, frame: 0x26262a, table: { len: 2.1, wid: 1.0, top: 0.52 } },
  };
  // a colour as the eye should see it (the game's own hexes go to the card as light, and come out pale)
  const seen = function (h) { const f = function (v) { v /= 255; return Math.round(255 * (v < 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); }; return f(h >> 16 & 255) << 16 | f(h >> 8 & 255) << 8 | f(h & 255); };
  for (const k in FINE) for (const c of ["ledge", "back", "cab", "frame"]) FINE[k][c] = seen(FINE[k][c]);
  const REAL_LEVEL = 2;                                 // index into WALL.levels: the 0.96 board
  const COL = {
    body: 0xdcddd8, upright: 0xb7b9b6, board: 0xe9e9e4, kick: 0x4c5056,
    rail: 0xc3c7ca, ticket: 0xf6f6f0, sale: 0xf0cf36, perf: 0xe4e5e1,
    coolFrame: 0x1e2124, coolWire: 0x8d9398, coolLight: 0xe6eef0, handle: 0xc9ced3,
    lam: 0x6f5642, stone: 0xd9d5cc, splash: 0x3b3431, black: 0x1c1d1f, steel: 0xaab0b5,
    warmLight: 0xffcf8f,
  };
  const HEADER = [0x2f5d8a, 0x8a3530, 0x2f7a4a, 0x7a5a2a, 0x4a3f78, 0x1f6f6a];

  const PLANS = [];
  // a streamed job's store plans go with it (core/citystream.js)
  if (CBZ.streamBus) CBZ.streamBus(PLANS, "storePlans");
  const BY_LOT = new WeakMap();
  const RECTS = new WeakMap();            // shell group -> local rects (fitout_work.js reads them)
  const S = { arena: null, live: [], scanT: 0, refreshed: false };
  const LIT = { value: 0.12 };           // night self-lit share (the fit-out's own formula)

  function econ() { return CBZ.cityEcon || null; }
  function fmt$(n) { n = Math.round(n || 0); return "$" + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function hash01(x, z, k) { return CBZ.hash01 ? CBZ.hash01(x, z, k) : 0.5; }
  function today() { return (CBZ.paceDay ? CBZ.paceDay() : 0) | 0; }

  /* ============================================================
     0. SHARED MATERIALS + THE LABEL ATLAS (built once, never freed)
     ============================================================ */
  function litHook(mat, extra) {
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.uSgLit = LIT;
      if (extra) extra(sh);
      sh.fragmentShader = sh.fragmentShader
        .replace("void main() {", "uniform float uSgLit;\nvoid main() {")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * uSgLit;");
    };
    return mat;
  }
  let _mats = null;
  function perfTex() {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const x = c.getContext("2d");
    x.fillStyle = "#e6e7e3"; x.fillRect(0, 0, 128, 128);
    x.fillStyle = "#6f7275";
    const p = 128 / 12;
    for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) {
      x.beginPath(); x.arc((i + 0.5) * p, (j + 0.5) * p, 1.7, 0, Math.PI * 2); x.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  function mats() {
    if (_mats) return _mats;
    const fix = litHook(new THREE.MeshLambertMaterial({ vertexColors: true }));
    const perf = litHook(new THREE.MeshLambertMaterial({ vertexColors: true, map: perfTex() }));
    const glass = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.2, depthWrite: false });
    const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
    // THE STOCK: every product on every shelf is its own baked catalog model
    // (CBZ.itemAssetBaked: the model's part colours as vertex colours), drawn
    // instanced through this one material. It takes the fit-out's night share
    // like the fixtures, so a lit shop's goods are lit with it.
    const stock = litHook(new THREE.MeshLambertMaterial({ vertexColors: true }));
    const wt = CBZ.fitoutTex ? CBZ.fitoutTex("veneer") : null, wood = litHook(new THREE.MeshLambertMaterial({ vertexColors: true, map: wt }));
    const block = litHook(new THREE.MeshLambertMaterial({ color: 0xffffff }));      // (a unit from across the street: plainOf)
    for (const m of [fix, perf, wood, glass, glow, stock, block]) m._shared = true;
    _mats = { fix: fix, perf: perf, wood: wood, glass: glass, glow: glow, stock: stock, block: block };
    return _mats;
  }

  /* ---- WHAT A PRODUCT IS ON A SHELF -----------------------------------------
     A shelf holds NOTHING or a REAL catalog item. There is no other kind of
     goods in this file (2026-10-31; the owner: "I hate the gas stations when
     you put fake products. It should be empty shelves and then real assets,
     like an apple on the shelf that you can have in your inventory"). The
     label atlas of cereal boxes, cans, chip bags and jars that could not be
     bought is deleted. A product's shelf geometry is its item model, baked
     once (one geometry, vertex colours) and re-seated with its base at y = 0
     and centred on its footprint, at its REAL size: a water bottle is 21 cm
     tall on the shelf because it is 21 cm tall in your hand. */
  // what is made of its own stuff (geo.userData.paper: a scanned shoe, a pair of glasses, a watch) keeps it, lit like the rest of the shop
  const OWN = new WeakMap(), photo = function (sh) { sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\n\tdiffuseColor.rgb = pow(diffuseColor.rgb, vec3(2.0));"); };
  function stockMat(geo) {
    const f = geo.userData.paper; if (!f) return mats().stock;
    const lit = function (m) {
      if (!m.isMeshLambertMaterial) return m;
      let l = OWN.get(m); if (!l) { l = litHook(new THREE.MeshLambertMaterial({ map: m.map, vertexColors: m.vertexColors }), photo); l._shared = true; l.name = (m.name || "goods") + " on a shelf"; OWN.set(m, l); }
      return l;
    }, m = f();
    return Array.isArray(m) ? m.map(lit) : lit(m);
  }
  const PROTO = Object.create(null);           // name -> { geo, w, h, d, tris } | null
  const shoeId = function (name) { const e = econ(), it = e && e.ITEMS[name]; return (it && it.shoe) || null; };
  const glassesId = function (name) { const e = econ(), it = e && e.ITEMS[name]; return !!it && it.slot === "glasses"; };
  // form "one": a single shoe, seen from its side, as it stands on a ledge
  function protoOf(name, form) {
    const key = form ? name + "|" + form : name;
    if (PROTO[key] !== undefined) return PROTO[key];
    if (form) {
      const id = shoeId(name), src = id && CBZ.shoepack && CBZ.shoepack.ready() && CBZ.shoepack.shape(id, true);
      if (!src) return (PROTO[key] = protoOf(name));
      const of = function (few) { const g = CBZ.shoepack.shape(id, few).clone(); g.rotateY(-Math.PI / 2); g.userData = { paper: CBZ.shoepack.material }; return g; };
      return (PROTO[key] = seated(of(true), name, of(false)));
    }
    PROTO[name] = null;
    const E = CBZ.eyewear, eye = E && E.shelf && glassesId(name) && E.shelf(name, true);
    if (eye) {
      const of = function (q) { const g = q.geo.clone(); g.userData = { paper: function () { return q.mat; } }; return g; };
      return (PROTO[name] = seated(of(eye), name, of(E.shelf(name))));
    }
    const W = CBZ.wristwatch, row = econ() && econ().ITEMS[name];
    if (row && row.slot === "watch" && W && W.shelf) {
      const of = function (far) { const q = W.shelf(W.named(name, row), far, 0x756c5e), g = q.geo.clone(); g.userData = { paper: function () { return q.mat; } }; return g; };
      return (PROTO[name] = seated(of(true), name, of(false)));
    }
    if (!CBZ.itemAssetBaked) return null;
    let m = null;
    // the shelf copy: the same model at half the round segments (itemassets.js
    // SHELF LOD) — a facing of twelve bottles never needs hero roundness
    try { m = CBZ.itemAssetBaked(null, name, null, { lod: 0.5 }); } catch (err) { m = null; }
    if (!m || !m.geometry || !m.geometry.attributes.position) return null;
    const src = m.geometry;
    if (!src.boundingBox) src.computeBoundingBox();
    const bb = src.boundingBox;
    if (!isFinite(bb.min.x) || !isFinite(bb.max.x)) return null;
    const geo = src.clone();
    if (FACE_OUT[name]) geo.rotateX(1.38);      // (modelled lying on its back, its head at -Z)
    return (PROTO[name] = seated(geo, name, shoeId(name) && CBZ.shoepack.ready() ? (function () { const g = CBZ.shoepack.pair(shoeId(name)).clone(); g.userData = { paper: CBZ.shoepack.material }; return g; })() : null));
  }
  // its base on y 0, the middle of its footprint on the origin; near: the same thing as it is seen from an arm's length (nearer, below)
  function seated(geo, name, near) {
    geo.computeBoundingBox(); const bb = geo.boundingBox.clone(), id = shoeId(name), I = id && CBZ.shoepack && CBZ.shoepack.info(id);
    for (const g of near ? [geo, near] : [geo]) { g.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); g.computeBoundingBox(); g.computeBoundingSphere(); g._shared = true; if (CBZ.itemAssetShare) CBZ.itemAssetShare(g); }
    return { geo: geo, near: near || null, w: bb.max.x - bb.min.x, h: bb.max.y - bb.min.y, d: bb.max.z - bb.min.z, tone: I ? I.main : null,
      tris: ((geo.index ? geo.index.count : geo.attributes.position.count) / 3) | 0 };
  }

  /* ============================================================
     1. THE FIXTURE KIT — boxes into merge buckets (vertex colour)
     ============================================================ */
  const FACES = [
    { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] }, { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
    { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] }, { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
    { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
  ];
  const HC = new THREE.Color();
  function Kit(fy) {
    const B = Object.create(null);
    function bk(key) { return B[key] || (B[key] = { pos: [], nor: [], col: [], uv: [], idx: [] }); }
    // (x, y, z) = CENTRE, building-local.
    function box(key, x, y, z, w, h, d, hex) {
      if (!(w > 0.001 && h > 0.001 && d > 0.001)) return;
      const k = bk(key);
      HC.setHex(hex >>> 0);
      const hw = w / 2, hh = h / 2, hd = d / 2, ext = [hw, hh, hd];
      for (let f = 0; f < 6; f++) {
        const F = FACES[f];
        if (f === 3 && y - hh <= fy + 0.01) continue;                     // no underside on the floor
        const nx = F.n[0], ny = F.n[1], nz = F.n[2];
        const cx = x + nx * hw, cy = y + ny * hh, cz = z + nz * hd;
        const uh = Math.abs(F.u[0]) * ext[0] + Math.abs(F.u[1]) * ext[1] + Math.abs(F.u[2]) * ext[2];
        const vh = Math.abs(F.v[0]) * ext[0] + Math.abs(F.v[1]) * ext[1] + Math.abs(F.v[2]) * ext[2];
        const base = k.pos.length / 3;
        for (let q = 0; q < 4; q++) {
          const su = (q === 0 || q === 3) ? -1 : 1, sv = q < 2 ? -1 : 1;
          const px = cx + F.u[0] * su * uh + F.v[0] * sv * vh;
          const py = cy + F.u[1] * su * uh + F.v[1] * sv * vh;
          const pz = cz + F.u[2] * su * uh + F.v[2] * sv * vh;
          k.pos.push(px, py, pz); k.nor.push(nx, ny, nz);
          // contact shade: the foot of every vertical face, the underside of boards
          let s = 1;
          if (ny === 0) { const up = py - fy; if (up < 0.3) s = 0.7 + 0.3 * Math.max(0, up / 0.3); }
          else if (ny < 0) s = 0.78;
          k.col.push(HC.r * s, HC.g * s, HC.b * s);
          if (key === "wood") {                                             // (the grain along the longer way of the face)
            const U = nx ? pz : px, V = ny ? pz : py, s2 = uh >= vh;
            k.uv.push((s2 ? V : U) / 1.6 + x * 0.37, (s2 ? U : V) / 1.6 + y * 0.61);
          } else if (key === "perf") {
            const U = nx ? pz : px, V = ny ? pz : py;
            k.uv.push(U / 0.3, V / 0.3);
          }
        }
        k.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    function finish(group) {
      const M = mats(), out = [];
      for (const key in B) {
        const k = B[key];
        if (!k.idx.length) continue;
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(k.pos, 3));
        g.setAttribute("normal", new THREE.Float32BufferAttribute(k.nor, 3));
        g.setAttribute("color", new THREE.Float32BufferAttribute(k.col, 3));
        if (key === "perf" || key === "wood") g.setAttribute("uv", new THREE.Float32BufferAttribute(k.uv, 2));
        const n = k.pos.length / 3;
        g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(k.idx), 1) : new THREE.BufferAttribute(new Uint16Array(k.idx), 1));
        g.computeBoundingSphere();
        const m = new THREE.Mesh(g, M[key] || M.fix);
        m.castShadow = false; m.receiveShadow = key !== "glow" && key !== "glass";
        if (key === "glass") m.renderOrder = 2;
        m.matrixAutoUpdate = false; m.updateMatrix();
        group.add(m); out.push(m);
      }
      return out;
    }
    return { box: box, finish: finish };
  }

  /* ============================================================
     2. THE PLAN — pure data, computed once at city build
     ============================================================ */
  function frameOf(b) {
    const dr = b.localDoor;
    if (!dr) return null;
    const inx = dr.nx || 0, inz = dr.nz || 0;
    if (!inx && !inz) return null;
    const tx = -inz, tz = inx, along = Math.abs(inx) > 0.5;
    const halfIn = (along ? b.w : b.d) / 2, halfTan = (along ? b.d : b.w) / 2;
    const wt = b.wt != null ? b.wt : 0.4;
    const F = {
      inx: inx, inz: inz, tx: tx, tz: tz, along: along, halfIn: halfIn, halfTan: halfTan, wt: wt,
      Ti: halfTan - wt, Bi: 2 * halfIn - wt,
      x: function (d, l) { return inx * (-halfIn + d) + tx * l; },
      z: function (d, l) { return inz * (-halfIn + d) + tz * l; },
      d: function (x, z) { return x * inx + z * inz + halfIn; },
      l: function (x, z) { return x * tx + z * tz; },
    };
    return F;
  }
  // a box in the door frame: centre (d, l), BOTTOM y0, extent du on IN, dl on the tangent
  function fbox(kit, F, key, d, l, y0, du, dl, h, col) {
    kit.box(key, F.x(d, l), y0 + h / 2, F.z(d, l), F.along ? du : dl, h, F.along ? dl : du, col);
  }
  function clearAt(b, F, d, l, pad) { return !b.clearFloorPoint || b.clearFloorPoint(F.x(d, l), F.z(d, l), pad); }

  function counterOf(b, F) {
    const s = CBZ.fitoutSiteOf ? CBZ.fitoutSiteOf(b) : null;
    const rec = s && s.floors && s.floors[0];
    // an island shop (world/island_shops.js) stands its own counter and says where
    const K = (rec && rec.info && rec.info.counter) || b.counterLocal || null;
    if (!K) return null;
    const cIn = F.d(K.x, K.z), cLat = F.l(K.x, K.z);
    const hIn = (F.along ? K.w : K.d) / 2, hLat = (F.along ? K.d : K.w) / 2;
    return { cIn: cIn, cLat: cLat, hIn: hIn, hLat: hLat };
  }

  // a board goods can stand on. (d, l) is the FRONT-EDGE MIDPOINT; the run is
  // `len` along `ax` (IN or tangent), goods face `fd` (+/-1) on the OTHER axis.
  function board(plan, o) { plan.boards.push(o); return o; }

  function planWalls(plan, prof, F, b, K) {
    const out = [];
    const H = b.planHints || {};
    const end = Math.min(2 * F.halfIn - (H.backKeep != null ? H.backKeep : 5.0), K && !H.past ? K.cIn - K.hIn - 1.8 : 1e9);      // (past: a room so wide its walls run on either side of the counter)
    for (let si = 0; si < prof.walls.length; si++) {
      const s = prof.walls[si];
      const L0 = H.wallStart != null ? H.wallStart : prof.wallStart, n = Math.floor((end - L0) / BAY);
      if (n < 1) continue;
      // test each bay: centre + both ends, with the unit's half-depth as pad
      const ok = [];
      for (let i = 0; i < n; i++) {
        const dc = L0 + (i + 0.5) * BAY, lc = s * (F.Ti - plan.wall.deep / 2);
        const pad = plan.wall.deep / 2 - 0.06;
        ok.push(clearAt(b, F, dc, lc, pad) && clearAt(b, F, dc - BAY / 2 + 0.08, lc, pad) && clearAt(b, F, dc + BAY / 2 - 0.08, lc, pad));
      }
      let i = 0;
      while (i < n) {
        if (!ok[i]) { i++; continue; }
        let j = i;
        while (j + 1 < n && ok[j + 1]) j++;
        out.push({ s: s, d0: L0 + i * BAY, d1: L0 + (j + 1) * BAY, bays: j - i + 1 });
        i = j + 1;
      }
    }
    // fromBack: only the run nearest the counter on each side
    if (prof.fromBack) {
      for (let i = out.length - 1; i >= 0; i--) {
        if (out.some(function (q) { return q !== out[i] && q.s === out[i].s && q.d1 > out[i].d1; })) out.splice(i, 1);
      }
    }
    // a small trade keeps only a few bays
    if (prof.maxBays) {
      for (const r of out) if (r.bays > prof.maxBays) {
        if (prof.fromBack) r.d0 = r.d1 - prof.maxBays * BAY; else r.d1 = r.d0 + prof.maxBays * BAY;
        r.bays = prof.maxBays;
      }
    }
    return out;
  }

  function planLanes(plan, prof, F, b, K) {
    const out = [];
    if (!prof.lanes) return out;
    // A SHALLOW SHELL STILL HAS A SHOP FLOOR. A town outfitter 24 m wide and
    // 15 m deep got no gondolas at all (5.6 m in from the door to 6.6 m short
    // of the back wall left 2.8 m, under the 3 m floor): two short runs of
    // wall bays by the door and an empty hall to the till. Where the counter
    // is known, the lanes run to the queue in front of it; a shallow shell
    // starts them nearer the door.
    const d0 = prof.centreStart || (2 * F.halfIn < 18 ? 4.2 : 5.6);
    const d1 = Math.min(2 * F.halfIn - (2 * F.halfIn < 18 ? 4.6 : 6.6), K ? K.cIn - K.hIn - 2.2 : 1e9);
    if (d1 - d0 < 3) return out;
    // the main aisle: door (lat 0) to the till (lat cLat), 1.5 m clear each side
    const aLo = Math.min(0, K ? K.cLat : 0) - 1.5, aHi = Math.max(0, K ? K.cLat : 0) + 1.5;
    const W = GOND.half, AIS = 1.8;
    const maxOuter = F.Ti - WALL.deep - 1.5;             // an aisle in front of the wall bays
    // as many lanes as fit at a real aisle pitch (<= the trade's count), spread
    // EVENLY from the main aisle to the wall aisle: a store floor, not a cluster
    // of gondolas in the middle of an empty hall
    const n = Math.max(0, Math.min(prof.lanes, Math.floor((maxOuter - 1.6) / (2 * W + AIS))));
    if (!n) return out;
    const pitch = (maxOuter - 1.6) / n;
    for (const s of prof.laneSide ? [prof.laneSide] : [-1, 1]) {       // (one side only: the other half of the floor is the trade's own pieces)
      for (let k = 0; k < n; k++) {
        const c = s * (1.6 + pitch * (k + 0.5));
        if (c + W > aLo && c - W < aHi) continue;
        // segments of <= 8 m, split by 2 m cross aisles
        const L = d1 - d0, nSeg = Math.max(1, Math.ceil((L + 2) / 10));
        const seg = (L - 2 * (nSeg - 1)) / nSeg;
        if (seg < 2.4) continue;
        for (let q = 0; q < nSeg; q++) {
          let a = d0 + q * (seg + 2), z = a + seg;
          // shrink from both ends until every sample along the spine is clear
          let good = false;
          for (let tries = 0; tries < 6 && z - a >= 2.4; tries++) {
            let bad = false;
            for (let t = a + 0.2; t <= z - 0.2 + 1e-6; t += 0.9) if (!clearAt(b, F, t, c, W + 0.05)) { bad = true; break; }
            if (!bad && !clearAt(b, F, z - 0.2, c, W + 0.05)) bad = true;
            if (!bad) { good = true; break; }
            a += 0.6; z -= 0.6;
          }
          if (!good) continue;
          out.push({ c: c, d0: a, d1: z });
        }
      }
    }
    return out;
  }

  /* DISPLAY TABLES (an island optician's frames, a phone shop's handsets):
     a waist-high table either side of the walk from the door to the till,
     the real stock on its top facing the aisle. Only when the shop asks
     (b.planHints.tables) and only where the floor is clear. */
  const PLAIN_TABLE = { len: 1.6, wid: 0.8, top: 0.9 };
  function planTables(plan, F, b, K) {
    const TABLE = plan.table, n = (b.planHints && b.planHints.tables) | 0, out = [];
    if (plan.fine) return fineFloor(plan, F, b, K);
    if (!n) return out;
    const d0 = 2.2, d1 = K ? K.cIn - K.hIn - 1.2 : 2 * F.halfIn - 3;
    if (d1 - d0 < TABLE.len) return out;
    const dm = (d0 + d1) / 2;
    const runEdge = F.Ti - (plan.runs.length ? WALL.deep + 1.1 : 0.9);
    for (const s of [1, -1]) {
      if (out.length >= n) break;
      const c = s * Math.min(runEdge - TABLE.wid / 2, 1.5 + TABLE.wid / 2);
      if (Math.abs(c) < 1.2 + TABLE.wid / 2) continue;
      let ok = true;
      for (let t = -TABLE.len / 2; t <= TABLE.len / 2 + 1e-6; t += TABLE.len / 2) if (!clearAt(b, F, dm + t, c, TABLE.wid / 2 + 0.1)) { ok = false; break; }
      if (!ok) continue;
      out.push({ c: c, d0: dm - TABLE.len / 2, d1: dm + TABLE.len / 2, fd: -s });
    }
    return out;
  }

  /* A fine shop's floor: display tables in rows either side of the walk to the till, an aisle round every one; in a shoe shop
     the row by the wall is the benches people try them on at. */
  function fineFloor(plan, F, b, K) {
    const T = plan.table, out = [], aisle = 1.3, edge = F.Ti - (plan.runs.length ? plan.wall.deep + 1.05 : 0.9), d0 = 2.3, d1 = K ? K.cIn - K.hIn - 1.7 : 2 * F.halfIn - 3;
    const rows = Math.min(4, Math.floor((d1 - d0 + aisle) / (T.len + aisle))); if (rows < 1) return out;       // (a hall gets room between them, not a hundred of them)
    const pitch = rows > 1 ? (d1 - d0 - T.len) / (rows - 1) : 0, first = rows > 1 ? d0 + T.len / 2 : (d0 + d1) / 2;
    for (let q = 0; q < rows; q++) for (const s of [1, -1]) for (let c = 1.4 + T.wid / 2, col = 0; c + T.wid / 2 <= edge && col < 2; c += T.wid + aisle + Math.max(0, Math.min(1.2, (edge - 6) * 0.2)), col++) {
      const d = first + q * pitch, bench = plan.kind === "shoes" && col > 0, half = bench ? 0.27 : T.wid / 2; let ok = true;
      for (const u of [-0.5, 0, 0.5]) for (const w of [-1, 1]) if (!clearAt(b, F, d + u * T.len, s * c + w * half, 0.1)) ok = false;
      if (!ok) continue;
      if (bench) plan.benches.push({ c: s * c, d0: d - 0.8, d1: d + 0.8 }); else out.push({ c: s * c, d0: d - T.len / 2, d1: d + T.len / 2, fd: -s });
    }
    return out;
  }

  // The ledge stands just inside an actual pane. Choose a span in the
  // door frame, not world X (towns can rotate the entire building).
  const WINDOW_TRADES = {
    store: 0x366954, food: 0x9d4839, pharmacy: 0x347965, gas: 0xa53434,
    hardware: 0xa4582b, electronics: 0x254453, eyewear: 0x4b4142, shoes: 0x2b2927, clothing: 0x432e26,
    boutique: 0x342734, pawn: 0x67503c, security: 0x364352, transit: 0x384458,
  };
  function windowCase(plan, b) {
    const F = plan.F, accent = WINDOW_TRADES[plan.kind];
    if (!accent || !b.shopBays || plan.tables.length && !plan.fine || F.Bi < 6) return null;
    const dir = F.along ? F.tz : F.tx;
    const d0 = F.wt + 0.12, d1 = d0 + 0.62;
    for (const bay of b.shopBays) {
      if (bay[2] > 0.86 || bay[3] < 1.42) continue;
      // Keep the door swing, a metre in front for the shopper, corner
      // fittings and a continuous aisle to the register free.
      const a = dir > 0 ? bay[0] : -bay[1], z = dir > 0 ? bay[1] : -bay[0];
      const lo = Math.max(a + 0.12, -F.Ti + 1.35, z > 0 ? 1.95 : -Infinity);
      const hi = Math.min(z - 0.12, F.Ti - 1.35, a < 0 ? -1.95 : Infinity);
      if (hi - lo < 1.25) continue;
      const l = (lo + hi) / 2, len = Math.min(2.48, hi - lo);
      let ok = true;
      for (const u of [l-len/2, l, l+len/2]) for (const v of [d0, d1, d1+1.02]) {
        if (!b.clearFloorPoint(F.x(v, u), F.z(v, u), 0.09)) ok = false;
      }
      if (ok) return { d0, d1, l, len, accent };
    }
    return null;
  }

  /* A SHOP THAT SELLS SHOES IS PLANNED WHEN THE SCANS ARE HERE (entities/shoepack.js), at once if they are. */
  const SHOELESS = new Set();
  function waitShoes(lot) {
    const K = CBZ.shoepack; if (!K || K.ready() || !K.coming() || lot.island) return false;      // (an island's shop is made as he comes up to it: what is there then is on its shelves)
    if (!SHOELESS.size) K.whenReady(function () { const L = Array.from(SHOELESS); SHOELESS.clear(); for (const l of L) CBZ.storeGoodsPlan(l); });
    SHOELESS.add(lot); return true;
  }
  function planLot(lot) {
    const e = econ(), b = lot && lot.building;
    if (!e || !b) return null;
    if (b.gunstore || b.jewelry) return null;                    // flagship walk-ins
    if (b.venue && !b.goodsShim) return null;                    // (city/venues.js: a cinema's sweets are behind its counter)
    const kind = (b.shop && b.shop.kind) || lot.kind || "";
    // (a TOWN's gun shop, pawn shop, outfitter or jeweller is a small shell with
    //  no flagship file standing its floor: its stock goes on shelves like any
    //  store's. Gang City's own are the walk-ins.)
    // (a town shop its trade's own file stands, on the room plan city/towngen.js
    //  gives it as buildings.js gives Gang City's, b.shopPlan, is a walk-in too)
    if (SKIP[kind] && !(TOWN_SHELVED[kind] && lot.town && !b.shopPlan && !(CBZ.clothingWalkIn && CBZ.clothingWalkIn(lot)))) return null;
    // (a shell planned as rooms, b.shopPlan, is its plan's: the security firm's
    //  front office sells over its desk, it has no gondolas through its walls)
    if (b.shopPlan && b.shopPlan.kind === kind) return null;
    // (an island trade names its own: the chandlery's torches and first aid)
    let stock = (e.stockFor(kind, lot) || []).filter(function (n) { return !!e.ITEMS[n] && !MADE[n]; });
    if (stock.some(shoeId) && waitShoes(lot)) return null;
    if (CBZ.shoepack && CBZ.shoepack.coming()) stock = stock.filter(function (n) { return !shoeId(n); });
    if (!stock.length) return null;
    // (a FIXED floor, b.fixedPlan, is laid out by the shell that owns it: a
    //  filling station's store, CBZ.storeGoodsStation below)
    const FX = b.fixedPlan || null;
    if (!FX && typeof b.clearFloorPoint !== "function") return null;
    const F = frameOf(b);
    if (!F || (!FX && F.Ti < 3.2)) return null;
    const trade = CBZ.shopTrade ? CBZ.shopTrade(lot) : null, room = trade && trade.room, RM = CBZ.fitoutRooms;
    // (the fit-out's room for this trade says first what floor it leaves the shelves)
    const prof = (RM && RM.goodsProfile && RM.goodsProfile(lot, kind)) || (typeof room === "object" && room) || PROFILE[room || kind] || DEFAULT_PROFILE;
    const K = counterOf(b, F);
    const FY = ((b.floorTops && b.floorTops[0] != null) ? b.floorTops[0] : 0.14) + 0.06;

    const plan = {
      lot: lot, kind: kind, prof: prof, F: F, K: K, FY: FY, cx: lot.cx, cz: lot.cz,
      runs: [], lanes: [], cooler: null, coffee: null, warmer: null, benches: [], table: (!b.fixedPlan && FINE[kind] && FINE[kind].table) || PLAIN_TABLE, fine: b.fixedPlan ? null : FINE[kind] || null, wall: b.fixedPlan ? WALL : FINE[kind] || WALL,
      boards: [], tickets: [], slots: [], names: [], rects: [],
      group: null, built: false, meshes: [], cols: [], prod: Object.create(null), units: 0, tris: 0,
    };
    const W2 = new THREE.Vector3();
    plan.toWorld = function (lx, ly, lz) {
      W2.set(lx, ly || 0, lz);
      const g = plan.lot.building && plan.lot.building.group;
      // updateWorldMatrix(true, false) walks the ANCESTORS first: a town root
      // that has not yet composed its own matrixWorld must not leave the shell
      // composed against identity.
      if (g) {
        try {
          if (g.updateWorldMatrix) g.updateWorldMatrix(true, false);
          else g.updateMatrixWorld(true);
          W2.applyMatrix4(g.matrixWorld);
        } catch (err) { /* no transform available: local IS world */ }
      }
      return W2;
    };

    // ---- the runs, the lanes, and what takes a slice of them ----
    if (FX) {
      plan.runs = (FX.runs || []).slice(); plan.lanes = (FX.lanes || []).slice(); plan.tables = [];
      plan.cooler = FX.cooler || null; plan.coffee = FX.coffee || null; plan.aisles = FX.aisles || null;
      plan.racks = FX.racks || null;                        // (boards the shell drew itself, a checkout's rack of small things)
      if (FX.warmerTop != null && K && K.hLat > 1.2) plan.warmer = { l: K.cLat + (K.hLat - 0.52), d: K.cIn - K.hIn + 0.3, top: FX.warmerTop };
    } else {
    plan.runs = planWalls(plan, prof, F, b, K);
    plan.lanes = (b.planHints && b.planHints.lanes === 0) ? [] : planLanes(plan, prof, F, b, K);
    plan.tables = planTables(plan, F, b, K);
    // the cooler takes the BACK bays of the first run on its preferred side
    if (prof.cooler && plan.runs.length) {
      const pref = plan.runs.filter(function (r) { return r.s === 1; }).concat(plan.runs.filter(function (r) { return r.s === -1; }));
      for (const r of pref) {
        const bays = Math.min(r.bays, Math.max(2, Math.ceil(prof.cooler * 0.78 / BAY)));
        if (bays < 2) continue;
        const d1 = r.d1, d0 = d1 - bays * BAY;
        plan.cooler = { s: r.s, d0: d0, d1: d1, doors: Math.max(2, Math.floor((d1 - d0) / 0.76)) };
        r.d1 = d0; r.bays -= bays;
        break;
      }
    }
    // the coffee station takes the FRONT two bays of the other side
    if (prof.coffee && plan.runs.length) {
      const other = plan.cooler ? -plan.cooler.s : -1;
      const r = plan.runs.filter(function (q) { return q.s === other && q.bays >= 3; })[0];
      const r2 = r || plan.runs.filter(function (q) { return q.bays >= 3; })[0];
      if (r2) { plan.coffee = { s: r2.s, d0: r2.d0, d1: r2.d0 + 2 * BAY }; r2.d0 += 2 * BAY; r2.bays -= 2; }
    }
    plan.runs = plan.runs.filter(function (r) { return r.bays >= 1 && r.d1 - r.d0 > BAY - 0.01; });
    if (prof.warmer && K && K.hLat > 1.2) {
      // the end of the counter away from the till (the till sits at lat -0.7)
      const sd = K.cLat - 0.7 <= K.cLat ? 1 : -1;
      plan.warmer = { l: K.cLat + sd * (K.hLat - 0.52), d: K.cIn - K.hIn + 0.3, top: 1.245 };
    }
    }

    if (!FX) plan.window = windowCase(plan, b);
    layoutBoards(plan);
    if (!plan.boards.length && !plan.cooler) return null;
    stockShelves(plan, stock);

    // footprints (building-local) for the fit-out's occupancy ledger
    const R = function (dA, dB, lA, lB, wall) {
      const xa = F.x(dA, lA), xb = F.x(dB, lB), za = F.z(dA, lA), zb = F.z(dB, lB);
      plan.rects.push({ x0: Math.min(xa, xb), x1: Math.max(xa, xb), z0: Math.min(za, zb), z1: Math.max(za, zb),
        d0: Math.min(dA, dB), d1: Math.max(dA, dB), wall: !!wall });
    };
    for (const r of plan.runs) R(r.d0, r.d1, r.s * F.Ti, r.s * (F.Ti - plan.wall.deep - 0.03), true);
    if (plan.cooler) R(plan.cooler.d0, plan.cooler.d1, plan.cooler.s * F.Ti, plan.cooler.s * (F.Ti - COOL.deep - 0.05), true);
    if (plan.coffee) R(plan.coffee.d0, plan.coffee.d1, plan.coffee.s * F.Ti, plan.coffee.s * (F.Ti - 0.7), true);
    for (const q of plan.benches) R(q.d0, q.d1, q.c - 0.27, q.c + 0.27, false);
    for (const g of plan.lanes) R(g.d0, g.d1, g.c - GOND.half - 0.02, g.c + GOND.half + 0.02, false);
    for (const t of plan.tables) R(t.d0, t.d1, t.c - plan.table.wid / 2, t.c + plan.table.wid / 2, false);
    if (plan.window) {
      const v = plan.window;
      R(v.d0, v.d1 + 0.86, v.l - v.len/2, v.l + v.len/2, false);
    }
    if (b.group) RECTS.set(b.group, plan.rects);

    refreshWorld(plan);
    BY_LOT.set(lot, plan);
    return plan;
  }

  /* ---- where every board is (pure data; the kit draws the same numbers) ---- */
  function layoutBoards(plan) {
    const F = plan.F, FY = plan.FY;
    // wall bays
    for (const r of plan.runs) {
      const s = r.s, L = r.d1 - r.d0, dm = (r.d0 + r.d1) / 2, N = plan.fine;
      if (N) {
        N.levels.forEach(function (lv, k) {
          board(plan, { kind: "wall", run: r, d: dm, l: s * (F.Ti - 0.03 - N.sd), ax: "in", len: L - 0.1, fd: -s, sd: N.sd,
            y: FY + lv, clr: (N.levels[k + 1] || N.h) - lv - 0.03, level: k });
        });
        continue;
      }
      for (let k = 0; k < WALL.levels.length; k++) {
        const dep = k === 0 ? WALL.deep - 0.02 : (k <= 2 ? WALL.deep - 0.05 : WALL.deep - 0.11);
        const clr = (k + 1 < WALL.levels.length ? WALL.levels[k + 1] - 0.028 : WALL.h + 0.02) - WALL.levels[k] - 0.02;
        board(plan, { kind: "wall", run: r, d: dm, l: s * (F.Ti - dep), ax: "in", len: L - 0.08, fd: -s, sd: dep - 0.05,
          y: FY + WALL.levels[k], clr: clr, level: k });
      }
    }
    // gondolas: two faces + two end caps each
    for (const g of plan.lanes) {
      const bd0 = g.d0 + GOND.cap, bd1 = g.d1 - GOND.cap, L = bd1 - bd0, dm = (bd0 + bd1) / 2;
      for (const s of [-1, 1]) for (let k = 0; k < GOND.levels.length; k++) {
        const clr = (k + 1 < GOND.levels.length ? GOND.levels[k + 1] - 0.028 : GOND.h + 0.02) - GOND.levels[k] - 0.02;
        board(plan, { kind: "gond", lane: g, d: dm, l: g.c + s * GOND.half, ax: "in", len: L - 0.06, fd: s, sd: GOND.half - 0.07,
          y: FY + GOND.levels[k], clr: k === GOND.levels.length - 1 ? 0.34 : clr, level: k });
      }
      for (const e of [-1, 1]) for (let k = 0; k < 3; k++) {
        const lv = GOND.levels[k];
        const clr = GOND.levels[k + 1] - 0.028 - lv - 0.02;
        board(plan, { kind: "cap", lane: g, d: e < 0 ? g.d0 : g.d1, l: g.c, ax: "tan", len: 2 * GOND.half - 0.1, fd: e,
          sd: GOND.cap - 0.06, y: FY + lv, clr: clr, level: k });
      }
    }
    // the display tables: one board each, the top, facing the main aisle
    const TABLE = plan.table;
    for (const t of plan.tables || []) {
      if (plan.fine) for (const e of [-1, 1])                  // (served from both sides)
        board(plan, { kind: "table", d: (t.d0 + t.d1) / 2, l: t.c + e * (TABLE.wid / 2 - 0.05), ax: "in", len: TABLE.len - 0.16, fd: e, sd: TABLE.wid / 2 - 0.08, y: FY + TABLE.top, clr: 0.5, level: REAL_LEVEL });
      else board(plan, { kind: "table", d: (t.d0 + t.d1) / 2, l: t.c + t.fd * (TABLE.wid / 2 - 0.04), ax: "in", len: TABLE.len - 0.12,
        fd: t.fd, sd: TABLE.wid - 0.16, y: FY + TABLE.top, clr: 0.5, level: REAL_LEVEL });
    }
    for (const r of plan.racks || []) board(plan, Object.assign({ kind: "rack", level: 0 }, r, { y: FY + r.y }));
    // Open both sides so the same stock can be seen through the window
    // and taken from the aisle. Ticket strips are on the aisle side.
    if (plan.window) {
      const v = plan.window;
      for (let k = 0; k < 2; k++) board(plan, {
        kind: "window", d: v.d1, l: v.l, ax: "tan", fd: 1, len: v.len - 0.1,
        sd: 0.54, y: FY + (k ? 0.91 : 0.43), clr: k ? 0.58 : 0.41, level: k,
      });
    }
    // the cooler's shelves
    if (plan.cooler) {
      const C = plan.cooler, dm = (C.d0 + C.d1) / 2;
      for (let k = 0; k < COOL.levels.length; k++) {
        const clr = (k + 1 < COOL.levels.length ? COOL.levels[k + 1] - 0.02 : COOL.h - 0.34) - COOL.levels[k] - 0.02;
        board(plan, { kind: "cool", d: dm, l: C.s * (F.Ti - COOL.deep + 0.06), ax: "in", len: C.d1 - C.d0 - 0.14, fd: -C.s,
          sd: COOL.deep - 0.26, y: FY + COOL.levels[k], clr: clr, level: k });
      }
    }
  }

  // a point on a board: t along its run (centred), depth r back from its front edge
  function boardPt(F, bo, t, back) {
    let d = bo.d, l = bo.l;
    if (bo.ax === "in") { d += t; l -= bo.fd * back; } else { l += t; d -= bo.fd * back; }
    return { x: F.x(d, l), z: F.z(d, l) };
  }
  function faceYaw(F, bo) {
    // the direction the goods face, as a local vector, as a yaw
    let fx, fz;
    if (bo.ax === "in") { fx = F.tx * bo.fd; fz = F.tz * bo.fd; } else { fx = F.inx * bo.fd; fz = F.inz * bo.fd; }
    return Math.atan2(fx, fz);
  }

  /* ---- THE STOCK: every unit on every board is a real, buyable item --------
     A SLOT is one COLUMN of one product on a board: `units` front to back
     (local position + yaw), `left` of them on the shelf, `held` in a
     customer's hands. Taking a unit takes the FRONT one (the back one stays,
     the way a shelf empties); the day's restock fills every column back up.
     Blocks of one product are faced up side by side (a block of six waters,
     not one), each block with its price ticket on the board's channel. */
  const GAP = 0.006;                         // between facings
  const LOOSE = { Banana: 1, Orange: 1, Apple: 1, Newspaper: 1, Tomato: 1, Carrot: 1, Corn: 1, Croissant: 1, Doughnut: 1, Taco: 1, Burrito: 1, Steak: 1, Sausages: 1,
    "Fresh Fish": 1, "Fried Fish": 1, Prawns: 1, Crab: 1, Comb: 1, "Safety Razor": 1, Compass: 1, "Work Gloves": 1, "Leather belt": 1, "Tooled belt, silver buckle": 1 };   // laid out, never stacked
  function newSlot(plan, name, bo, units, form) {
    const sl = { plan: plan, lot: plan.lot, name: name, form: form || "", units: units, left: units.length, held: 0, day: -1,
      clr: bo ? bo.clr : 0.3, x: 0, y: 0, z: 0 };
    plan.slots.push(sl);
    if (plan.names.indexOf(name) < 0) plan.names.push(name);
    plan.units += units.length;
    plan.tris += units.length * (protoOf(name, form) ? protoOf(name, form).tris : 0);
    return sl;
  }
  // a product's footprint on a board: along the board (fw), into it (fd),
  // and whether it turns a quarter to fit (a long thing laid along the run)
  function fitOn(P, bo) {
    if (!P || P.h > bo.clr - 0.01) return null;
    if (P.d <= bo.sd - 0.01) return { fw: P.w, fd: P.d, h: P.h, turn: 0 };
    if (P.w <= bo.sd - 0.01) return { fw: P.d, fd: P.w, h: P.h, turn: Math.PI / 2 };
    return null;
  }
  // one block of `n` facings starting at t0 (board-centred t), `rows` deep
  function columnHeight(bo, name, fit) {
    if (fit.h >= 0.04 || LOOSE[name]) return 1;
    const cap = isLow ? 2 : fit.h < 0.02 ? 6 : 4;
    return Math.max(1, Math.min(cap, Math.floor((Math.min(bo.clr, 0.16) - 0.01) / (fit.h + 0.001))));
  }
  function placeBlock(plan, bo, t0, name, fit, n, rows) {
    const F = plan.F, yaw0 = faceYaw(F, bo) + fit.turn;
    for (let u = 0; u < n; u++) {
      const tc = t0 + u * (fit.fw + GAP) + fit.fw / 2;
      // a FLAT thing (a candy bar, a pack of gum, a blister strip) is stacked
      // the way a shop stacks it, so a block of them reads from the aisle;
      // the units run top-front first, which is the one a hand takes
      const stack = plan.kind === "eyewear" ? 1 : columnHeight(bo, name, fit);
      const units = [];
      for (let r = 0; r < rows; r++) {
        const p = boardPt(F, bo, tc, 0.014 + fit.fd / 2 + r * (fit.fd + GAP));
        const j = (hash01(p.x * 7.1 + r, p.z * 3.3 + u, 0x9ab3) - 0.5) * (stack > 1 ? 0.04 : 0.10);   // a hand-faced shelf, not a render
        for (let k = stack - 1; k >= 0; k--) {
          const jk = stack > 1 ? (hash01(p.x + k, p.z - r, 0x51c7) - 0.5) * 0.08 : 0;
          units.push({ lx: p.x, ly: bo.y + 0.002 + k * (fit.h + 0.001), lz: p.z, yaw: yaw0 + j + jk });
        }
      }
      newSlot(plan, name, bo, units);
    }
    plan.tickets.push({ bo: bo, t: t0 + Math.min(0.04, fit.fw * 0.4), sale: hash01(t0, bo.y * 7 + bo.d, 0x5a1e) < 0.12 });
  }
  function rowsFor(fit, bo, cap) {
    const deep = Math.max(1, Math.floor((bo.sd - 0.02) / (fit.fd + GAP)));
    const want = fit.fd < 0.09 ? 3 : fit.fd < 0.2 ? 2 : 1;
    return Math.max(1, Math.min(deep, want, cap || 3));
  }
  function overBudget(plan, share) {
    const k = share || 1;
    return plan.units >= UNIT_BUDGET * k || plan.tris >= TRI_BUDGET * k;
  }

  // fill boards with blocks of `names`, round robin, so every product shows
  // before any repeats; a product that does not fit a board is skipped there
  function fillBoards(plan, boards, names, rowCap, seed, share, even) {
    if (!names.length) return;
    // no one product takes the store: each has a ceiling on its units, so a
    // tray of gum cannot eat the budget a wall of water needed
    const cap = Math.max(18, Math.ceil(UNIT_BUDGET * (share || 1) * 1.6 / names.length));
    const had = Object.create(null);
    for (const sl of plan.slots) had[sl.name] = (had[sl.name] | 0) + sl.units.length;
    let ptr = 0;
    for (let bi = 0; bi < boards.length; bi++) {
      const bo = boards[bi];
      let pos = bo._pos != null ? bo._pos : -bo.len / 2 + 0.02;      // (after what seedBoards stood there)
      const end = bo.len / 2 - 0.02;
      // every board has its share of what is left to draw, so the last ones down are as full as the first: what is dear to
      // draw stands one deep and a little further apart, and gives way to something cheaper where the share is thin
      const spare = Math.max(0, TRI_BUDGET * (share || 1) - plan.tris) / (boards.length - bi), was = plan.tris;
      const rate = function (n, f) { return protoOf(n).tris * columnHeight(bo, n, f) / (f.fw + GAP); };
      let least = Infinity; for (const n of names) { const f = fitOn(protoOf(n), bo); if (f && (had[n] | 0) < cap) least = Math.min(least, rate(n, f)); }
      let misses = 0;
      while (pos < end - 0.05 && misses < names.length && !overBudget(plan, share)) {
        const name = names[ptr % names.length];
        const P = protoOf(name), fit = fitOn(P, bo);
        if (!fit || fit.fw + GAP > end - pos || (had[name] | 0) >= cap) { ptr++; misses++; continue; }
        const may = Math.max(1, spare - (plan.tris - was)) / (end - pos), per1 = rate(name, fit);
        if (per1 > Math.max(may * 1.9, least * 1.6)) { ptr++; misses++; continue; }
        if (per1 > may) fit.fw = Math.min(end - pos - GAP, fit.fw * Math.min(1.35, per1 / may));
        // `even`: every block costs the same to draw, so a long floor is wide in cereal boxes and narrow in honey jars
        const target = (0.26 + 0.34 * hash01(bi * 3.7 + pos, bo.y + seed, 0x2c9d)) * (even ? Math.min(2.4, even * (fit.fw + GAP) / (P.tris * columnHeight(bo, name, fit))) : 1);
        let n = Math.max(1, Math.round(target / (fit.fw + GAP)));
        if (fit.fw > 0.25) n = Math.min(n, 2);
        n = Math.min(n, Math.floor((end - pos) / (fit.fw + GAP)));
        if (fit.fw < 0.05) n = Math.min(n, 8);           // (a tray of the little things, not a metre of them)
        if (n < 1) { ptr++; misses++; continue; }
        const rows = isLow ? 1 : Math.min(rowsFor(fit, bo, rowCap), Math.max(1, Math.floor(may / per1)));
        // Reserve the whole facing before drawing it. A final stack of
        // blister packs used to overrun a phone's budget by thousands.
        const per = rows * columnHeight(bo, name, fit), k = share || 1;
        n = Math.min(n, Math.floor((TRI_BUDGET * k - plan.tris) / (P.tris * per)),
          Math.floor((UNIT_BUDGET * k - plan.units) / per));
        if (n < 1) { ptr++; misses++; continue; }
        misses = 0;
        placeBlock(plan, bo, pos, name, fit, n, rows);
        had[name] = (had[name] | 0) + n * per;
        pos += n * (fit.fw + GAP) + 0.03;
        ptr++;
      }
      bo._pos = pos;
    }
  }
  /* EVERY PRODUCT WITHIN REACH. The shelf verb takes the column nearest your
     hand (nearestSlot): a column at the same spot on a board above or below
     one laid earlier is never the nearest, so a product that only stood up
     on the top board or down on the deck over another's columns could not be
     taken at all, and the counter did not sell it either ("it is on the
     shelves"). The station shop's burner phones were that: twelve products on
     one bay, and the phones went on the top board. So before the fill, one
     block of each product goes on the best boards (eye level first): those
     columns are laid first, so where you stand in front of one it is the
     one your hand reaches. */
  function seedBoards(plan, boards, names) {
    for (let ni = 0; ni < names.length; ni++) {
      const name = names[ni], P = protoOf(name);
      for (let bi = 0; bi < boards.length; bi++) {
        const bo = boards[bi], fit = fitOn(P, bo);
        if (!fit) continue;
        const pos = bo._pos != null ? bo._pos : -bo.len / 2 + 0.02, end = bo.len / 2 - 0.02;
        if (fit.fw + GAP > end - pos) continue;
        const n = Math.max(1, Math.min(fit.fw > 0.25 ? 1 : 2, Math.floor((end - pos) / (fit.fw + GAP))));
        placeBlock(plan, bo, pos, name, fit, n, rowsFor(fit, bo, 2));
        bo._pos = pos + n * (fit.fw + GAP) + 0.03;
        break;
      }
    }
  }

  /* A FINE SHOP'S LEDGES: one of everything, then one of everything again, an even step apart from end to end, and no two of
     a kind over each other. What the store may draw decides the step, so the last ledge is as full as the first. */
  function stockFine(plan, pool, names) {
    const N = plan.fine, F = plan.F, TABLE = N.one ? 0.36 : 0.27, tables = pool.filter(function (bo) { return bo.kind === "table"; }).reduce(function (n, bo) { return n + bo.len; }, 0), room = pool.reduce(function (n, bo) { return n + bo.len; }, 0) - tables;
    const form = function (bo) { return N.one && bo.kind === "wall" ? "one" : ""; };
    let each = 0; for (const n of names) each += protoOf(n, N.one ? "one" : "").tris / names.length;
    // (the tables are filled first: what lies on them is what he bends over)
    const onTables = tables / TABLE * each * (N.one ? 2 : 1), step = Math.max(N.pitch, room * each / Math.max(FINE_BUDGET * 0.3, FINE_BUDGET * 0.94 - onTables), room / (UNIT_BUDGET * 0.8));
    // (what is over a thing is another, and so is what is over that: each ledge starts seven on from the one under it)
    const L = names.length, ys = Array.from(new Set(pool.filter(function (bo) { return bo.kind === "wall"; }).map(function (bo) { return bo.y; }))).sort(function (a, b) { return a - b; }), walls = Array.from(new Set(pool.filter(function (bo) { return bo.kind === "wall"; }).map(function (bo) { return bo.d + "|" + bo.l; })));
    let laid = 0;
    for (const bo of pool) {
      const f = form(bo), wide = bo.kind === "table" ? TABLE : f || !N.one ? step : Math.max(step, 0.27), n = Math.max(1, Math.floor(bo.len / wide)), w = bo.len / n;
      let at = bo.kind === "wall" ? ys.indexOf(bo.y) * Math.min(7, n) + walls.indexOf(bo.d + "|" + bo.l) * 10 : laid;
      for (let i = 0; i < n; i++) for (let miss = 0; miss < names.length; miss++) {
        const name = names[at++ % names.length], P = protoOf(name, f), fit = fitOn(P, bo);
        if (!fit || fit.fw > w - 0.01) continue;
        const t = -bo.len / 2 + (i + 0.5) * w, p = boardPt(F, bo, t, 0.012 + fit.fd / 2), h = hash01(p.x * 7.1, p.z * 3.3 + bo.y, 0x9ab3) - 0.5;
        newSlot(plan, name, bo, [{ lx: p.x, ly: bo.y + 0.001, lz: p.z, yaw: faceYaw(F, bo) + fit.turn + (f ? 0.16 : 0) + h * 0.10 }], f);
        break;
      }
      if (bo.kind !== "wall") laid = at;
    }
    // one it had no room for is still sold over the counter
  }

  function stockShelves(plan, stock) {
    const F = plan.F, e = econ();
    const has = function (n) { return !!(e && e.ITEMS[n]) && !!protoOf(n); };
    const names = stock.filter(has);
    const used = new Set();
    // the cold case: drinks (and the grab-and-go sandwiches), two deep
    const cold = names.filter(function (n) { return COLD[n]; });
    const coolBoards = plan.boards.filter(function (bo) { return bo.kind === "cool"; })
      .sort(function (a, c) { return Math.abs(a.level - 2.4) - Math.abs(c.level - 2.4); });
    if (cold.length && coolBoards.length) {
      seedBoards(plan, coolBoards, cold);
      fillBoards(plan, coolBoards, cold, plan.aisles ? 1 : 2, 7, plan.aisles ? 0.22 : 0.3, plan.aisles ? 2200 : 0);        // (a third of the store's budget at most)
      for (const sl of plan.slots) used.add(sl.name);
    }
    // the hot case on the counter: two tiers, three a tier
    if (plan.warmer) {
      const hot = names.filter(function (n) { return HOT[n]; });
      const W = plan.warmer;
      for (let i = 0; i < 6 && hot.length; i++) {
        const name = hot[i % hot.length], tier = (i / 3) | 0, col = i % 3;
        const l = W.l + (col - 1) * 0.26, d = W.d + 0.02;
        newSlot(plan, name, null, [{ lx: F.x(d, l), ly: W.top + (tier ? 0.252 : 0.05), lz: F.z(d, l), yaw: Math.atan2(-F.inx, -F.inz) }]).clr = 0.17;
      }
      for (let i = 0; i < Math.min(6, hot.length); i++) used.add(hot[i]);
    }
    // the coffee station: a row of cups by the brewer
    if (plan.coffee) {
      for (const name of names) {
        if (!BREW[name]) continue;
        const C = plan.coffee, l = C.s * (F.Ti - 0.34), d = C.d0 + 1.35;
        for (let u = 0; u < 4; u++) {
          const dd = d + u * 0.11;
          newSlot(plan, name, null, [{ lx: F.x(dd, l), ly: plan.FY + 0.92, lz: F.z(dd, l), yaw: Math.atan2(-C.s * F.tx, -C.s * F.tz) }]).clr = 0.3;
        }
        used.add(name);
      }
    }
    // everything else down the boards: the tables first (a phone shop's
    // handsets), then eye level, then the levels either side of it, the deck
    // and the top board last — the budget runs out up there, not mid-aisle.
    // A shop without a warmer or coffee counter still sells its full menu.
    // Only remove products that actually got a facing on a dedicated fixture.
    const dry = names.filter(function (n) { return !used.has(n); });
    const RANK = { window: [1, -2], wall: [3, 1, 0, 2, 4], gond: [3, 1, 0, 2], cap: [2, 1, 0] };
    const pool = plan.boards.filter(function (bo) { return bo.kind !== "cool"; });
    pool.sort(function (a, c) {
      const ra = a.kind === "table" ? -1 : (RANK[a.kind] || [])[a.level], rc = c.kind === "table" ? -1 : (RANK[c.kind] || [])[c.level];
      return (ra == null ? 9 : ra) - (rc == null ? 9 : rc) || (a.kind === "cap") - (c.kind === "cap") || a.d - c.d;
    });
    if (plan.fine && dry.length) stockFine(plan, pool, dry);
    else if (plan.kind === "eyewear" && dry.length) {
      // (a shell that laid its own floor: one facing per stand, spaced round the room)
      const span = pool.reduce(function (n, bo) { return n + bo.len; }, 0), pitch = Math.max(.2, span / (dry.length * 8));
      let cursor = 0;
      for (const bo of pool) for (let i = 0, n = Math.max(1, Math.round(bo.len / pitch)); i < n && !overBudget(plan, 1); i++) {
        const name = dry[cursor % dry.length], fit = fitOn(protoOf(name), bo);
        if (!fit || fit.fw + .02 > bo.len / n) continue;
        placeBlock(plan, bo, -bo.len / 2 + (i + .5) * bo.len / n - fit.fw / 2, name, fit, 1, 1); cursor++;
      }
    } else {
      // A long floor (fixedPlan.aisles, the names each lane carries under its sign): one deep, the lanes that are
      // cheap to draw first and each a fair share of what is left, so the boards are full from end to end.
      const A = plan.aisles || [], dear = function (L) { let k = 0; for (const n of L) k += 1 / (protoOf(n).tris / protoOf(n).w); return L.length / k; };
      const jobs = A.map(function (L, i) { return { on: pool.filter(function (bo) { return bo.lane && bo.lane === plan.lanes[i]; }), of: L.filter(has) }; }).filter(function (q) { return q.of.length; });
      jobs.sort(function (a, c) { return dear(a.of) - dear(c.of); });
      for (const L of new Set((plan.racks || []).map(function (r) { return r.names; }))) jobs.unshift({ on: pool.filter(function (bo) { return bo.kind === "rack" && bo.names === L; }), of: L.filter(has), few: 1 });
      jobs.forEach(function (q, i) {
        const now = Math.max(plan.tris / TRI_BUDGET, plan.units / UNIT_BUDGET);
        seedBoards(plan, q.on, q.of); fillBoards(plan, q.on, q.of, 1, 13 + i, now + (1 - now) * (q.few ? 0.08 : 1 / (jobs.length - i)), 2200);
      });
      if (!A.length) { seedBoards(plan, pool, dry); fillBoards(plan, pool, dry, 2, 13); }
    }
    for (const sl of plan.slots) { const u = sl.units[0]; sl.lx = u.lx; sl.ly = u.ly; sl.lz = u.lz; }
  }

  /* WORLD COORDINATES ARE A DERIVED, REFRESHABLE FACT. */
  function refreshWorld(plan) {
    const w0 = plan.toWorld(0, 0, 0);
    plan.cx = w0.x; plan.cz = w0.z;
    // Cache a local floor test once per transform. Touch targeting used to
    // reach through the front glass and even through the floor above.
    const b = plan.lot.building;
    if (b.group?.matrixWorld && b.w && b.d) {
      plan.fromWorld = new THREE.Matrix4().copy(b.group.matrixWorld).invert();
    }
    const F = plan.F;
    // The origin above already updated every ancestor of this shell. All
    // columns share that transform during this synchronous refresh.
    const frame = b.group?.matrixWorld;
    const world = function (x, y, z) { w0.set(x, y || 0, z); return frame ? w0.applyMatrix4(frame) : w0; };
    for (let i = 0; i < plan.boards.length; i++) {
      const bo = plan.boards[i], c = boardPt(F, bo, 0, bo.sd / 2), w = world(c.x, bo.y, c.z);
      bo.wx = w.x; bo.wy = w.y; bo.wz = w.z;
      const yaw = faceYaw(F, bo), w2 = world(c.x + Math.sin(yaw), bo.y, c.z + Math.cos(yaw));
      const dx = w2.x - bo.wx, dz = w2.z - bo.wz, dl = Math.hypot(dx, dz) || 1;
      bo.wfx = dx / dl; bo.wfz = dz / dl;
    }
    for (let i = 0; i < plan.slots.length; i++) {
      const sl = plan.slots[i], w = world(sl.lx, sl.ly, sl.lz);
      const P = protoOf(sl.name, sl.form), h = (P && P.h) ? P.h : 0.14;
      sl.x = w.x; sl.y = w.y; sl.z = w.z;
      // Anchor the interaction prompt directly at the product's physical center
      // (without `ay`, anchorOf adds +0.9m on top of shelf height, floating the
      // Take prompt near the ceiling far above the shelf item).
      sl.ay = w.y + h * 0.5;
      sl.ar = Math.min(0.14, Math.max(0.06, h * 0.5));
    }
    plan.worldFresh = true;
  }

  if (CBZ.addLandmass) CBZ.addLandmass(function (city) {
    const A = city || CBZ._settlementArena || (CBZ.city && CBZ.city.arena) || null;
    if (!A) return;
    for (let i = PLANS.length - 1; i >= 0; i--) {
      if (PLANS[i]._island) continue;                     // an island shop is its island's
      if (PLANS[i]._arena !== A) { teardownPlan(PLANS[i]); PLANS.splice(i, 1); }
    }
    for (let i = 0; i < PLANS.length; i++) if (!PLANS[i]._island) teardownPlan(PLANS[i]);
    S.live = S.live.filter(function (p) { return p._island; });
    const lots = A.shopLots || A.lots || [];
    for (let i = 0; i < lots.length; i++) {
      const lot0 = lots[i];
      if (!lot0 || !lot0.building || lot0.demolished) continue;
      const lot = shimOf(lot0);                 // (a filling station's store floor)
      if (!lot.building.group) continue;       // a shell not built yet (streamed): planned when it is
      // (a plan torn down above, or one a streamed parcel took with it, is planned again)
      const had = BY_LOT.get(lot);
      if (had && PLANS.indexOf(had) >= 0) continue;
      let p = null;
      try { p = planLot(lot); } catch (err) { p = null; }
      if (p) { p._arena = A; PLANS.push(p); }
    }
    S.arena = A;
    S.refreshed = false;
  }, 90.5);
  /* A SHOP WHOSE SHELL IS BUILT LATER (a streamed town parcel, city/towngen.js)
     is planned then: its plan reads the shell's own frame, so at boot it had
     nothing to plan against. */
  /* ITS ARTICLES FIRST, ONE AT A TIME. The plan wants the measure of everything the trade sells, and the first shop of a trade modelled and
     baked all of it in the step its shell was built: 112 ms, a gun shop's guns alone 58. The shells hand their lots in here; between the steps
     each article is made, then the floor is planned. Its shelves are drawn when he is near, and wait for that. */
  const LATE = []; let lateJ = null;
  function stockOf(lot) {
    const b = lot && lot.building, e = econ(); if (!b || !e) return [];
    return (e.stockFor((b.shop && b.shop.kind) || lot.kind || "", lot) || []).filter(function (n) { return !!e.ITEMS[n] && !MADE[n] && PROTO[n] === undefined; });
  }
  // (a job to a shop: the one he comes to may be put before the officers and clerks of the street, those after it wait their turn again)
  function* lateSteps() {
    const lot = LATE[0];
    try {
      if (lot.building && lot.building.group && !lot.demolished) for (const n of stockOf(lot)) {
        if (LATE[0] !== lot) return;                                   // (planned meanwhile, somebody asked; or another is wanted first)
        if (CBZ.itemAssetBakeSteps) { try { yield* CBZ.itemAssetBakeSteps(n, { lod: 0.5 }); } catch (err) { /* it has no model: protoOf says so */ } yield; }
        protoOf(n); yield;
      }
      if (LATE[0] === lot) { LATE.shift(); planNow(lot); }
    } catch (err) { if (LATE[0] === lot) LATE.shift(); throw err; } finally { lateJ = null; lateOn(); }
  }
  function lateOn() { if (!lateJ && LATE.length) lateJ = CBZ.inPieces(lateSteps(), { name: "a shop's goods" }); }
  // whoever must know a shop's floor now (its fit-out, a till) has it now
  function planOwed(lot) { const i = lot ? LATE.indexOf(lot) : -1; if (i >= 0) { LATE.splice(i, 1); planNow(lot); } }
  CBZ.storeGoodsPlan = function (lot) {
    if (!CBZ.inPieces || !CBZ.isMobileDevice) return planNow(lot);
    lot = shimOf(lot); if (!lot || lot.demolished || LATE.indexOf(lot) >= 0) return null;
    LATE.push(lot); lateOn();
    return null;
  };
  function planNow(lot) {
    const A = S.arena || (CBZ.city && CBZ.city.arena) || null;
    if (lot && lot.demolished) return null;
    lot = shimOf(lot);
    if (!A || !lot || !lot.building || !lot.building.group) return null;
    const had = BY_LOT.get(lot);
    if (had && PLANS.indexOf(had) >= 0) return null;          // planned, and still live
    let p = null;
    try { p = planLot(lot); } catch (err) { p = null; }
    if (p) { p._arena = A; PLANS.push(p); S.refreshed = false; }
    return p;
  }

  /* ============================================================
     3. THE LIVE BUILD — fixtures, goods, real stock, colliders
     ============================================================ */
  function* drawFixtures(plan, kit) {
    const F = plan.F, FY = plan.FY;
    if (plan.window) {
      const v = plan.window, mid = (v.d0 + v.d1) / 2;
      // Oak deck, recessed plinth, side stanchions, enamel band and
      // underside lighting. Shared fixture materials keep the draw count flat.
      fbox(kit, F, "fix", mid, v.l, FY, 0.51, v.len - 0.12, 0.1, 0x292726);
      fbox(kit, F, "fix", mid, v.l, FY + 0.1, 0.58, v.len - 0.04, 0.28, v.accent);
      for (const s of [-1, 1]) {
        fbox(kit, F, "fix", mid, v.l + s * (v.len / 2 - 0.025), FY + 0.43, 0.57, 0.045, 0.43, 0x534236);
        fbox(kit, F, "fix", mid + s * 0.293, v.l, FY + 0.28, 0.009, v.len - 0.045, 0.028, 0xd7b479);
      }
      for (const y of [0.38, 0.86]) fbox(kit, F, "fix", mid, v.l, FY + y, 0.62, v.len, 0.05, 0xbc946b);
      fbox(kit, F, "glow", v.d1 - 0.08, v.l, FY + 0.845, 0.048, v.len - 0.15, 0.015, COL.warmLight);
    }
    // Yield between bays so inPieces can honor the frame budget even
    // when the first shop has hundreds of fixtures and price tickets.
    yield;
    if (plan.fine) { for (const r of plan.runs) { drawFineWall(plan, kit, r); yield; } drawFineFloor(plan, kit); }
    // ---- wall bays ----
    for (let ri = 0; ri < (plan.fine ? 0 : plan.runs.length); ri++) {
      yield;
      const r = plan.runs[ri], s = r.s, L = r.d1 - r.d0, dm = (r.d0 + r.d1) / 2, UD = WALL.deep;
      fbox(kit, F, "perf", dm, s * (F.Ti - 0.013), FY, L, 0.024, WALL.top, COL.perf);                // back panel
      const hc = HEADER[(Math.abs(Math.round(dm * 3 + s * 7)) + ri) % HEADER.length];
      fbox(kit, F, "fix", dm, s * (F.Ti - 0.034), FY + WALL.h + 0.04, L, 0.018, WALL.top - WALL.h - 0.06, hc);   // header panel
      fbox(kit, F, "fix", dm, s * (F.Ti - 0.1), FY + WALL.h + 0.01, L, 0.16, 0.025, COL.body);             // top cap
      for (let i = 0; i <= r.bays; i++) {                                                              // uprights
        const d = Math.min(r.d1 - 0.025, Math.max(r.d0 + 0.025, r.d0 + i * BAY));
        fbox(kit, F, "fix", d, s * (F.Ti - 0.045), FY, 0.05, 0.042, WALL.h + 0.02, COL.upright);
      }
      for (const e of [r.d0 + 0.012, r.d1 - 0.012])                                                     // end panels
        fbox(kit, F, "fix", e, s * (F.Ti - UD / 2 - 0.01), FY, 0.024, UD + 0.02, WALL.h, COL.body);
      fbox(kit, F, "fix", dm, s * (F.Ti - UD + 0.012), FY, L - 0.05, 0.022, 0.12, COL.kick);                 // kick plate
      for (let k = 0; k < WALL.levels.length; k++) {
        const y = FY + WALL.levels[k];
        const dep = k === 0 ? UD - 0.02 : (k <= 2 ? UD - 0.05 : UD - 0.11);
        fbox(kit, F, "fix", dm, s * (F.Ti - dep / 2 - 0.02), y - 0.025, L - 0.05, dep - 0.02, 0.025, COL.board);   // board
        fbox(kit, F, "fix", dm, s * (F.Ti - dep - 0.006), y - 0.034, L - 0.05, 0.014, 0.04, COL.rail);            // price channel
      }
    }
    // ---- gondolas ----
    for (const g of plan.lanes) {
      yield;
      const bd0 = g.d0 + GOND.cap, bd1 = g.d1 - GOND.cap, L = bd1 - bd0, dm = (bd0 + bd1) / 2, W = GOND.half;
      fbox(kit, F, "perf", dm, g.c, FY, L, 0.05, GOND.h, COL.perf);                                    // spine
      fbox(kit, F, "fix", dm, g.c, FY + GOND.h, L + 0.04, 0.09, 0.03, COL.body);                        // top cap
      for (const e of [bd0 + 0.012, bd1 - 0.012]) fbox(kit, F, "fix", e, g.c, FY, 0.024, 2 * W + 0.02, GOND.h, COL.body);   // end panels
      const nUp = Math.max(1, Math.round(L / BAY));
      for (let i = 1; i < nUp; i++) fbox(kit, F, "fix", bd0 + i * (L / nUp), g.c, FY, 0.05, 0.075, GOND.h, COL.upright);
      for (const s of [-1, 1]) {
        fbox(kit, F, "fix", dm, g.c + s * (W - 0.011), FY, L - 0.05, 0.022, 0.12, COL.kick);
        for (let k = 0; k < GOND.levels.length; k++) {
          const y = FY + GOND.levels[k];
          fbox(kit, F, "fix", dm, g.c + s * (W / 2 + 0.01), y - 0.025, L - 0.05, W - 0.04, 0.025, COL.board);
          fbox(kit, F, "fix", dm, g.c + s * (W + 0.006), y - 0.034, L - 0.05, 0.014, 0.04, COL.rail);
        }
      }
      // end caps: a shallow display facing the cross aisle, cheeks either side
      for (const e of [-1, 1]) {
        const dc = e < 0 ? g.d0 + GOND.cap / 2 : g.d1 - GOND.cap / 2, outer = e < 0 ? g.d0 : g.d1;
        for (const s of [-1, 1]) fbox(kit, F, "fix", dc, g.c + s * (W - 0.012), FY, GOND.cap, 0.024, GOND.levels[2] + 0.36, COL.body);
        fbox(kit, F, "fix", outer - e * 0.011, g.c, FY, 0.022, 2 * W - 0.05, 0.12, COL.kick);
        for (let k = 0; k < 3; k++) {
          const y = FY + GOND.levels[k];
          fbox(kit, F, "fix", dc, g.c, y - 0.025, GOND.cap - 0.04, 2 * W - 0.05, 0.025, COL.board);
          fbox(kit, F, "fix", outer + e * 0.006, g.c, y - 0.034, 0.014, 2 * W - 0.05, 0.04, COL.rail);
        }
      }
    }
    // ---- the cooler bank ----
    if (plan.cooler) {
      const C = plan.cooler, s = C.s, L = C.d1 - C.d0, dm = (C.d0 + C.d1) / 2, CD = COOL.deep;
      const front = s * (F.Ti - CD);
      fbox(kit, F, "fix", dm, s * (F.Ti - 0.02), FY, L, 0.04, COOL.h, COL.coolFrame);                   // back
      for (const e of [C.d0 + 0.025, C.d1 - 0.025]) fbox(kit, F, "fix", e, s * (F.Ti - CD / 2), FY, 0.05, CD, COOL.h, COL.coolFrame);
      fbox(kit, F, "fix", dm, s * (F.Ti - CD / 2), FY + COOL.h - 0.3, L, CD, 0.3, COL.coolFrame);       // header
      fbox(kit, F, "fix", dm, s * (F.Ti - CD / 2), FY, L, CD, 0.16, COL.coolFrame);                     // base + grille
      for (let i = 0; i < 6; i++) fbox(kit, F, "fix", dm, front - s * 0.004, FY + 0.03 + i * 0.022, L - 0.12, 0.006, 0.008, 0x3a3e43);
      fbox(kit, F, "glow", dm, s * (F.Ti - 0.045), FY + 0.17, L - 0.1, 0.01, COOL.h - 0.48, COL.coolLight);   // lit interior back
      for (let k = 0; k < COOL.levels.length; k++)                                                    // wire shelves
        fbox(kit, F, "fix", dm, s * (F.Ti - CD / 2 - 0.04), FY + COOL.levels[k] - 0.02, L - 0.12, CD - 0.2, 0.02, COL.coolWire);
      const dw = L / C.doors;
      for (let i = 0; i <= C.doors; i++)                                                              // mullions
        fbox(kit, F, "fix", C.d0 + i * dw, front + s * 0.03, FY + 0.16, 0.05, 0.06, COOL.h - 0.46, COL.coolFrame);
      fbox(kit, F, "fix", dm, front + s * 0.03, FY + 0.16, L, 0.06, 0.05, COL.coolFrame);
      fbox(kit, F, "fix", dm, front + s * 0.03, FY + COOL.h - 0.35, L, 0.06, 0.05, COL.coolFrame);
      for (let i = 0; i < C.doors; i++) {
        const dc = C.d0 + (i + 0.5) * dw;
        fbox(kit, F, "glass", dc, front + s * 0.03, FY + 0.21, dw - 0.06, 0.012, COOL.h - 0.56, 0xdfeff5);
        const hd = dc + (i % 2 ? -1 : 1) * (dw / 2 - 0.09);
        fbox(kit, F, "fix", hd, front - s * 0.012, FY + 0.82, 0.025, 0.03, 0.72, COL.handle);             // handle
        fbox(kit, F, "glow", C.d0 + i * dw + 0.03, front + s * 0.07, FY + 0.2, 0.012, 0.02, COOL.h - 0.56, 0xf3f8fa);   // LED strip
      }
    }
    // ---- the coffee station ----
    if (plan.coffee) {
      const C = plan.coffee, s = C.s, L = C.d1 - C.d0, dm = (C.d0 + C.d1) / 2;
      fbox(kit, F, "fix", dm, s * (F.Ti - 0.31), FY + 0.1, L - 0.04, 0.6, 0.78, COL.lam);                // cabinet
      fbox(kit, F, "fix", dm, s * (F.Ti - 0.3), FY, L - 0.08, 0.56, 0.1, COL.black);                     // kick
      for (let i = 1; i < 3; i++) fbox(kit, F, "fix", C.d0 + i * L / 3, s * (F.Ti - 0.611), FY + 0.14, 0.008, 0.006, 0.7, 0x4a3a2c);
      fbox(kit, F, "fix", dm, s * (F.Ti - 0.33), FY + 0.88, L, 0.66, 0.04, COL.stone);                   // worktop
      fbox(kit, F, "fix", dm, s * (F.Ti - 0.012), FY + 0.92, L, 0.024, 1.2, COL.splash);                 // back panel
      fbox(kit, F, "fix", dm, s * (F.Ti - 0.17), FY + 2.12, L, 0.34, 0.22, COL.splash);                  // canopy
      fbox(kit, F, "glow", dm, s * (F.Ti - 0.3), FY + 2.1, L - 0.2, 0.05, 0.018, COL.warmLight);         // under-canopy light
      // the brewer: body, hood, two warmer plates
      const bd = C.d0 + 0.5;
      fbox(kit, F, "fix", bd, s * (F.Ti - 0.13), FY + 0.92, 0.6, 0.2, 0.66, COL.black);                  // tower
      fbox(kit, F, "fix", bd, s * (F.Ti - 0.31), FY + 1.36, 0.6, 0.2, 0.2, COL.steel);                   // brew head over the pots
      for (let i = 0; i < 2; i++) fbox(kit, F, "fix", C.d0 + 0.38 + i * 0.22, s * (F.Ti - 0.3), FY + 0.92, 0.17, 0.2, 0.03, 0x2a2a2a);
      // a lid + sugar caddy
      fbox(kit, F, "fix", C.d0 + 1.0, s * (F.Ti - 0.25), FY + 0.92, 0.26, 0.2, 0.1, 0x2a2d31);
      fbox(kit, F, "fix", C.d0 + 2.36, s * (F.Ti - 0.25), FY + 0.92, 0.18, 0.18, 0.12, COL.steel);
      // the station's own kit (not stock): two glass carafes on the plates
      // and the sleeves of empty cups in their dispenser
      for (let i = 0; i < 2; i++) {
        const cd = C.d0 + 0.38 + i * 0.22, cl = s * (F.Ti - 0.3);
        fbox(kit, F, "fix", cd, cl, FY + 0.95, 0.13, 0.13, 0.12, 0x3b2417);                         // the coffee in the pot
        fbox(kit, F, "glass", cd, cl, FY + 1.07, 0.14, 0.14, 0.08, 0xd9e6ea);                      // the glass over it
        fbox(kit, F, "fix", cd, cl, FY + 1.15, 0.10, 0.10, 0.03, COL.black);                       // the lid
        fbox(kit, F, "fix", cd, cl + s * 0.09, FY + 1.0, 0.03, 0.04, 0.1, COL.black);              // the handle
      }
      fbox(kit, F, "fix", C.d0 + 1.95, s * (F.Ti - 0.2), FY + 0.92, 0.36, 0.14, 0.42, COL.black);   // the cup dispenser
      for (let i = 0; i < 3; i++) fbox(kit, F, "fix", C.d0 + 1.83 + i * 0.12, s * (F.Ti - 0.28), FY + 1.34, 0.09, 0.09, 0.16, 0xf4f1ea);
    }
    // ---- display tables: a lacquered top on a plinth with a lit edge ----
    const TABLE = plan.table;
    for (const t of plan.fine ? [] : plan.tables || []) {
      const dm = (t.d0 + t.d1) / 2, L = t.d1 - t.d0, W = TABLE.wid;
      fbox(kit, F, "fix", dm, t.c, FY + 0.1, L - 0.3, W - 0.3, TABLE.top - 0.14, COL.black);               // plinth
      fbox(kit, F, "fix", dm, t.c, FY, L - 0.24, W - 0.24, 0.1, COL.kick);                                  // kick
      fbox(kit, F, "fix", dm, t.c, FY + TABLE.top - 0.04, L, W, 0.04, 0xeeeeea);                            // top
      fbox(kit, F, "fix", dm, t.c, FY + TABLE.top - 0.075, L - 0.02, W - 0.02, 0.035, COL.steel);           // edge band
      fbox(kit, F, "glow", dm, t.c + t.fd * (W / 2 - 0.15), FY + TABLE.top - 0.16, L - 0.36, 0.01, 0.02, 0xf3f8fa);   // under-lip light
    }
    // ---- the hot food warmer on the counter ----
    if (plan.warmer) {
      const Wm = plan.warmer, y = Wm.top, wl = Wm.l, wd = Wm.d;
      fbox(kit, F, "fix", wd, wl, y, 0.42, 0.84, 0.05, COL.steel);                                      // base
      for (const e of [-1, 1]) fbox(kit, F, "fix", wd, wl + e * 0.41, y + 0.05, 0.4, 0.02, 0.4, COL.steel);   // end frames
      fbox(kit, F, "fix", wd, wl, y + 0.43, 0.42, 0.84, 0.03, COL.steel);                               // lid
      fbox(kit, F, "glow", wd, wl, y + 0.415, 0.3, 0.7, 0.012, COL.warmLight);                          // heat lamp
      fbox(kit, F, "fix", wd + 0.02, wl, y + 0.24, 0.3, 0.8, 0.012, 0x9aa0a4);                         // wire tier
      fbox(kit, F, "glass", wd - 0.2, wl, y + 0.05, 0.01, 0.8, 0.38, 0xf2e6d8);                         // front glass
      fbox(kit, F, "glass", wd + 0.2, wl, y + 0.05, 0.01, 0.8, 0.38, 0xf2e6d8);                         // back glass
    }
    // ---- price tickets on every block ----
    let n = 0;
    for (const tk of plan.tickets) {
      if ((n++ & 31) === 0) yield;
      const bo = tk.bo;
      const off = 0.015;                          // proud of the price channel (or the wire shelf)
      let d = bo.d, l = bo.l;
      if (bo.ax === "in") { d += tk.t; l += bo.fd * off; } else { l += tk.t; d += bo.fd * off; }
      const tw = 0.06, th = 0.032;
      kit.box("fix", F.x(d, l), bo.y - 0.014, F.z(d, l),
        bo.ax === "in" ? (F.along ? tw : 0.004) : (F.along ? 0.004 : tw), th,
        bo.ax === "in" ? (F.along ? 0.004 : tw) : (F.along ? tw : 0.004), tk.sale ? COL.sale : COL.ticket);
    }
  }

  // ---- a fine shop's wall: cabinets below, slim ledges above, a line of light under each, a lit fascia over it all ----
  const BOXES = [0xf2f0ea, 0xc79a63, 0x1d1d1f, 0xd8562a, 0xf2f0ea, 0x9fb4c4, 0xc79a63, 0x7a1f24, 0x35523f].map(seen);
  function shoeBoxes(plan, kit, d0, d1, l, fd, y, rows, deep) {        // real boxes, end on, their labels to the room; now and then one is out
    const F = plan.F, w = 0.205, h = 0.128, n = Math.floor((d1 - d0) / w);
    for (let i = 0; i < n; i++) for (let k = 0; k < rows; k++) {
      const d = d0 + (i + 0.5) * (d1 - d0) / n, r = hash01(d * 9.1 + k, l * 5.3, 0x51c3); if (k === rows - 1 && r < 0.14) continue;
      const hex = BOXES[Math.floor(r * 997) % BOXES.length], in_ = (hash01(d, k + l, 0x77a1)) * 0.012;
      fbox(kit, F, "fix", d, l - fd * (deep / 2 + in_), y + k * h, w - 0.007, deep, h - 0.032, hex);
      fbox(kit, F, "fix", d, l - fd * (deep / 2 + in_ - 0.003), y + k * h + h - 0.032, w - 0.002, deep, 0.029, hex);        // the lid
      fbox(kit, F, "fix", d + 0.045, l - fd * (in_ - 0.001), y + k * h + 0.022, 0.07, 0.003, 0.044, seen(0xf7f7f2));
    }
  }
  function drawFineWall(plan, kit, r) {
    const F = plan.F, FY = plan.FY, N = plan.fine, s = r.s, L = r.d1 - r.d0, dm = (r.d0 + r.d1) / 2, at = function (off) { return s * (F.Ti - off); }, shoes = plan.kind === "shoes";
    fbox(kit, F, "fix", dm, at(0.012), FY + N.base, L, 0.022, N.top - N.base, N.back);
    // the cabinet
    fbox(kit, F, "fix", dm, at(N.deep / 2 - 0.03), FY, L, N.deep - 0.06, 0.07, seen(0x1a1817));
    fbox(kit, F, shoes ? "wood" : "fix", dm, at(N.deep / 2), FY + N.base - 0.03, L, N.deep, 0.03, N.ledge);
    if (shoes) {
      fbox(kit, F, "fix", dm, at(0.03), FY + 0.07, L, 0.04, N.base - 0.1, N.cab); fbox(kit, F, "fix", dm, at(N.deep / 2), FY + 0.07, L, N.deep - 0.02, 0.02, N.cab);
    } else fbox(kit, F, "wood", dm, at(N.deep / 2 - 0.01), FY + 0.07, L, N.deep - 0.02, N.base - 0.1, N.cab);
    for (let i = 0; i < r.bays; i++) {
      const a = r.d0 + i * BAY, m = a + BAY / 2;
      if (shoes) shoeBoxes(plan, kit, a + 0.03, a + BAY - 0.03, at(N.deep - 0.03), -s, FY + 0.09, 3, 0.31);
      else for (let q = 0; q < 2; q++) for (let k = 0; k < 3; k++) {         // two stacks of drawers a bay, a thin gap round each, a brass pull
        const d = m + (q - 0.5) * BAY / 2, h = (N.base - 0.12) / 3;
        fbox(kit, F, "wood", d, at(N.deep - 0.004), FY + 0.08 + k * h, BAY / 2 - 0.014, 0.012, h - 0.012, seen(0x8a684a));
        fbox(kit, F, "fix", d, at(N.deep + 0.010), FY + 0.08 + (k + 0.66) * h, 0.13, 0.012, 0.012, N.frame);
      }
    }
    for (let i = 0; i <= r.bays; i++) {
      const d = Math.min(r.d1 - 0.012, Math.max(r.d0 + 0.012, r.d0 + i * BAY)), end = i === 0 || i === r.bays;
      fbox(kit, F, "fix", d, at(end ? N.deep / 2 : 0.03), end ? FY : FY + N.base, end ? 0.024 : 0.016, end ? N.deep : 0.02, end ? N.h + 0.02 : N.h - N.base, N.frame);
    }
    // the ledges: a board, a bright lip, the light under it that falls on the one below
    N.levels.forEach(function (lv, k) {
      if (k) {
        fbox(kit, F, shoes ? "wood" : "fix", dm, at(0.022 + N.sd / 2), FY + lv - 0.016, L - 0.05, N.sd + 0.012, 0.016, N.ledge);
        fbox(kit, F, "glow", dm, at(N.sd - 0.004), FY + lv - 0.022, L - 0.07, 0.012, 0.006, 0xfff4e0);
      }
      // (light lies on the wall over a ledge and falls off down it)
      const up = (N.levels[k + 1] || N.h) - lv;
      fbox(kit, F, "fix", dm, at(0.025), FY + lv + up * 0.62, L - 0.05, 0.006, up * 0.38 - 0.018, seen(0xfffaf0));
    });
    fbox(kit, F, "fix", dm, at(0.022 + N.sd / 2), FY + N.h - 0.016, L, N.sd + 0.02, 0.022, N.frame);
    fbox(kit, F, "glow", dm, at(N.sd - 0.004), FY + N.h - 0.024, L - 0.07, 0.014, 0.008, 0xfff4e0);
    fbox(kit, F, "fix", dm, at(0.10), FY + N.h + 0.006, L, 0.16, N.top - N.h - 0.02, N.cab);
    fbox(kit, F, "glow", dm, at(0.184), FY + N.h + 0.03, L - 0.12, 0.006, 0.014, 0xffe2b4);
  }
  function drawFineFloor(plan, kit) {
    const F = plan.F, FY = plan.FY, N = plan.fine, T = plan.table, shoes = plan.kind === "shoes";
    for (const t of plan.tables) {
      const dm = (t.d0 + t.d1) / 2, L = T.len, W = T.wid, y = FY + T.top;
      if (shoes) {
        // a low oak table on black steel, boxes on the shelf under it
        fbox(kit, F, "wood", dm, t.c, y - 0.045, L, W, 0.045, seen(0xa9794c));
        for (const a of [-1, 1]) for (const c of [-1, 1]) fbox(kit, F, "fix", dm + a * (L / 2 - 0.05), t.c + c * (W / 2 - 0.05), FY, 0.04, 0.04, T.top - 0.045, N.frame);
        fbox(kit, F, "fix", dm, t.c, FY + 0.10, L - 0.08, W - 0.08, 0.025, N.frame);
        for (const c of [-1, 1]) shoeBoxes(plan, kit, dm - L / 2 + 0.12, dm + L / 2 - 0.12, t.c + c * (W / 2 - 0.08), c, FY + 0.125, 2, 0.31);
      } else {
        // a walnut cabinet, a white top with a felt inlay under each row, a mirror to turn to
        fbox(kit, F, "fix", dm, t.c, FY, L - 0.16, W - 0.16, 0.08, seen(0x1a1817));
        fbox(kit, F, "wood", dm, t.c, FY + 0.08, L - 0.06, W - 0.06, T.top - 0.12, N.cab);
        for (const c of [-1, 1]) for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) {
          const d = dm + (i - 1) * (L - 0.1) / 3, h = (T.top - 0.16) / 3;
          fbox(kit, F, "wood", d, t.c + c * (W / 2 - 0.028), FY + 0.095 + k * h, (L - 0.1) / 3 - 0.012, 0.012, h - 0.012, seen(0x8a684a));
          fbox(kit, F, "fix", d, t.c + c * (W / 2 - 0.018), FY + 0.095 + (k + 0.62) * h, 0.12, 0.014, 0.012, N.frame);
        }
        fbox(kit, F, "fix", dm, t.c, y - 0.04, L, W, 0.036, seen(0xf4f1ea));
        for (const c of [-1, 1]) fbox(kit, F, "fix", dm, t.c + c * (W / 4 - 0.005), y - 0.004, L - 0.08, W / 2 - 0.07, 0.004, seen(0x55606b));
        fbox(kit, F, "fix", dm, t.c, y, 0.16, 0.05, 0.012, N.frame); fbox(kit, F, "fix", dm, t.c, y + 0.012, 0.012, 0.012, 0.06, N.frame);
        fbox(kit, F, "fix", dm, t.c, y + 0.07, 0.22, 0.012, 0.30, N.frame); for (const c of [-1, 1]) fbox(kit, F, "fix", dm, t.c + c * 0.007, y + 0.08, 0.20, 0.002, 0.28, seen(0xc4d6de));
      }
    }
    for (const q of plan.benches) {                       // where they are tried on: a leather bench, a sloped foot rest, a mirror to stand before
      const dm = (q.d0 + q.d1) / 2, L = q.d1 - q.d0;
      fbox(kit, F, "fix", dm, q.c, FY + 0.34, L, 0.5, 0.045, seen(0x2a1d14)); fbox(kit, F, "fix", dm, q.c, FY + 0.385, L - 0.02, 0.49, 0.075, seen(0x6d4227));
      for (const u of [-1, 0, 1]) if (u) fbox(kit, F, "fix", dm + u * L / 6, q.c, FY + 0.46, 0.008, 0.485, 0.003, seen(0x4d2c18));
      for (const a of [-1, 1]) for (const c of [-1, 1]) fbox(kit, F, "fix", dm + a * (L / 2 - 0.06), q.c + c * 0.2, FY, 0.035, 0.035, 0.34, N.frame);
      fbox(kit, F, "fix", q.d1 + 0.22, q.c, FY, 0.05, 0.62, 0.03, N.frame); fbox(kit, F, "fix", q.d1 + 0.22, q.c, FY + 0.03, 0.03, 0.56, 0.86, N.frame); fbox(kit, F, "fix", q.d1 + 0.203, q.c, FY + 0.06, 0.004, 0.50, 0.80, seen(0xc4d6de));
    }
  }

  // the fixtures are SOLID while the store is live
  function fixtureCols(plan) {
    const F = plan.F, cols = [];
    const add = function (dA, dB, lA, lB, h) {
      const a = plan.toWorld(F.x(dA, lA), plan.FY, F.z(dA, lA));
      const ax = a.x, ay = a.y, az = a.z;
      const c = plan.toWorld(F.x(dB, lB), plan.FY, F.z(dB, lB));
      cols.push({ minX: Math.min(ax, c.x), maxX: Math.max(ax, c.x), minZ: Math.min(az, c.z), maxZ: Math.max(az, c.z),
        y0: ay - 0.1, y1: ay + h, ref: plan.group, _storegoods: true });
    };
    for (const r of plan.runs) add(r.d0, r.d1, r.s * F.Ti, r.s * (F.Ti - plan.wall.deep), plan.wall.top);
    for (const g of plan.lanes) add(g.d0, g.d1, g.c - GOND.half, g.c + GOND.half, GOND.h);
    if (plan.cooler) add(plan.cooler.d0, plan.cooler.d1, plan.cooler.s * F.Ti, plan.cooler.s * (F.Ti - COOL.deep), COOL.h);
    if (plan.coffee) add(plan.coffee.d0, plan.coffee.d1, plan.coffee.s * F.Ti, plan.coffee.s * (F.Ti - 0.64), 0.92);
    for (const t of plan.tables || []) add(t.d0, t.d1, t.c - plan.table.wid / 2, t.c + plan.table.wid / 2, plan.table.top);
    for (const q of plan.benches || []) add(q.d0, q.d1, q.c - 0.25, q.c + 0.25, 0.46);
    if (plan.window) {
      const v = plan.window;
      add(v.d0, v.d1, v.l - v.len/2, v.l + v.len/2, 0.91);
    }
    return cols;
  }

  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

  /* ---- THE STOCK, INSTANCED PER PRODUCT -------------------------------------
     One product = one InstancedMesh over its baked model, one instance per
     unit on the shelves. A unit that leaves the shelf is a zero matrix; the
     restock puts the matrix back. However deep the stock, a store is one
     draw call per product it sells. */
  // the day's restock, read lazily: a column refills when the day turns
  function onShelf(sl) {
    if (CBZ.shopShort && sl.plan && CBZ.shopShort(sl.plan.lot, sl.name)) return 0;        // (it did not come this morning: city/nightgoods.js)
    const d = today();
    if (sl.day !== d) { sl.day = d; sl.left = Math.max(0, sl.units.length - (sl.held | 0)); }
    return sl.left;
  }
  // the unit a hand takes: the front-most one still standing
  function frontUnit(sl) { return sl.units[sl.units.length - onShelf(sl)] || null; }
  function unitMatrix(u, out) {
    _v.set(u.lx, u.ly, u.lz); _e.set(0, u.yaw, 0); _q.setFromEuler(_e); _s.set(1, 1, 1);
    return out.compose(_v, _q, _s);
  }
  function syncSlot(sl) {
    const pr = sl.plan && sl.plan.prod[sl.form ? sl.name + "|" + sl.form : sl.name];
    if (!pr || !pr.mesh || sl.base == null) return;
    const left = onShelf(sl), n = sl.units.length;
    for (let k = 0; k < n; k++) pr.mesh.setMatrixAt(sl.base + k, k >= n - left && !sl.units[k].near ? unitMatrix(sl.units[k], _m4) : ZERO);
    pr.mesh.instanceMatrix.needsUpdate = true;
    if (pr.close && pr.close.of.length) closeUp(pr);
  }
  /* WITHIN AN ARM'S LENGTH OR TWO a pair of glasses or a shoe is the fine one: the CLOSE_N units nearest the eye leave the
     shelf's mesh for a second one of the same product. The same shape in the same place, so nothing is seen to change. */
  const CLOSE_R = isLow ? 2.6 : 3.6, CLOSE_N = isLow ? 34 : 70, CLOSE_EACH = 16;
  function closeUp(pr) {
    const im = pr.close.mesh; let n = 0;
    for (const c of pr.close.of) { const sl = c[0], k = c[1]; if (k >= sl.units.length - onShelf(sl)) im.setMatrixAt(n++, unitMatrix(sl.units[k], _m4)); }
    im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true;
  }
  const _eye = new THREE.Vector3(), _inv = new THREE.Matrix4();
  function nearer(plan, eye) {
    const g = plan.goodsGroup; if (!g) return;
    _eye.set(eye.x, eye.y, eye.z).applyMatrix4(_inv.copy(g.matrixWorld).invert());
    const at = plan.closeAt; if (at && Math.hypot(at.x - _eye.x, at.y - _eye.y, at.z - _eye.z) < 0.25) return; plan.closeAt = { x: _eye.x, y: _eye.y, z: _eye.z };
    const c = [];
    for (const key in plan.prod) { const pr = plan.prod[key]; if (pr.close) for (const sl of pr.slots) for (let k = 0; k < sl.units.length; k++) { const u = sl.units[k], d = Math.hypot(u.lx - _eye.x, u.ly - _eye.y, u.lz - _eye.z); if (d < CLOSE_R) c.push([d, pr, sl, k]); } }
    c.sort(function (a, b) { return a[0] - b[0]; }); if (c.length > CLOSE_N) c.length = CLOSE_N;
    for (const key in plan.prod) { const pr = plan.prod[key]; if (pr.close) { pr.close.was = pr.close.of; pr.close.of = []; } }
    for (const q of c) if (q[1].close.of.length < CLOSE_EACH) q[1].close.of.push([q[2], q[3]]);
    for (const key in plan.prod) {
      const pr = plan.prod[key], C = pr.close; if (!C) continue; const id = function (l) { return l.map(function (o) { return o[0].base + o[1]; }).sort().join(); };
      if (id(C.was) === id(C.of)) continue;
      const slots = new Set(); for (const o of C.was) { o[0].units[o[1]].near = false; slots.add(o[0]); } for (const o of C.of) { o[0].units[o[1]].near = true; slots.add(o[0]); }
      closeUp(pr); for (const sl of slots) syncSlot(sl);
    }
  }
  /* ON A PHONE, PAST TWENTY METRES a tin on a shelf is a mark of two pixels: it is drawn as a block of its size in its own
     colour, all the blocks of all the shops in one draw (core/drawpack.js plainForms), so three shops across a street cost
     what one did. */
  let UNIT = null;
  function plainOf(P) {
    if (P.plain) return P.plain;
    if (!UNIT) UNIT = new THREE.BoxGeometry(1, 1, 1);
    const plain = function (rgb) { return (P.plain = { err: 0.06, r: Math.hypot(P.w, P.h, P.d) / 2, y: P.h / 2, parts: [{ key: "goods", geo: UNIT, mat: mats().block, box: [P.w, P.h, P.d], at: [0, P.h / 2, 0], rgb: rgb }] }); };
    if (P.tone != null) { HC.setHex(P.tone); return plain([HC.r, HC.g, HC.b]); }
    const c = P.geo.attributes.color, a = P.geo.attributes.position, n = a.count, sum = [0, 0, 0]; let all = 0;
    for (let i = 0; i + 2 < n; i += 3) {                    // (its models are loose triangles: each by its size)
      const ux = a.getX(i + 1) - a.getX(i), uy = a.getY(i + 1) - a.getY(i), uz = a.getZ(i + 1) - a.getZ(i), vx = a.getX(i + 2) - a.getX(i), vy = a.getY(i + 2) - a.getY(i), vz = a.getZ(i + 2) - a.getZ(i);
      const S = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) + 1e-9; all += S;
      if (c) { sum[0] += c.getX(i) * S; sum[1] += c.getY(i) * S; sum[2] += c.getZ(i) * S; } else { sum[0] += S; sum[1] += S; sum[2] += S; }
    }
    return plain([sum[0] / all, sum[1] / all, sum[2] / all]);
  }
  function* drawStock(plan, group) {
    const out = [];
    const by = Object.create(null);
    for (const sl of plan.slots) { const k = sl.form ? sl.name + "|" + sl.form : sl.name; (by[k] || (by[k] = [])).push(sl); }
    for (const key in by) {
      const list = by[key], name = list[0].name, P = protoOf(name, list[0].form);
      if (!P) continue;
      let count = 0;
      for (const sl of list) { sl.base = count; count += sl.units.length; }
      const im = new THREE.InstancedMesh(P.geo, stockMat(P.geo), count);
      im.frustumCulled = false;                 // the instances span the store; the geometry's sphere does not
      im.castShadow = false; im.receiveShadow = false;
      im.matrixAutoUpdate = false; im.updateMatrix();
      im.userData.storeGood = name;
      const pr = plan.prod[key] = { mesh: im, slots: list, day: today(), close: null };
      for (const sl of list) { for (const u of sl.units) u.near = false; syncSlot(sl); }
      group.add(im); out.push(im);
      if (P.near && plan.fine) {
        const cm = new THREE.InstancedMesh(P.near, stockMat(P.near), Math.min(count, CLOSE_EACH)); cm.frustumCulled = false; cm.castShadow = cm.receiveShadow = false; cm.matrixAutoUpdate = false; cm.updateMatrix();
        cm.userData.storeGood = name; cm.count = 0; cm.visible = false; pr.close = { mesh: cm, of: [] }; group.add(cm); out.push(cm); plan.closeAt = null;
      }
      if (isLow && CBZ.plainForms && (!P.geo.index || P.tone != null)) CBZ.plainForms.add(im, plainOf(P));
      yield;
    }
    return out;
  }

  function isPlanDown(plan) {
    if (!plan) return false;
    const lot = plan.lot || null;
    const b = lot && lot.building;
    const g0 = b && b.group;
    const rb = g0 && g0.userData && g0.userData.bld;
    if (CBZ.isBuildingDown) {
      if (CBZ.isBuildingDown(lot, b)) return true;
      if (rb && rb !== b && CBZ.isBuildingDown(lot, rb)) return true;
    }
    if (lot && lot.demolished) return true;
    if (b && (b._tornDown || b.fallen)) return true;
    if (rb && (rb._tornDown || rb.fallen)) return true;
    if (g0 && g0.userData && (g0.userData._cbzDown || g0.userData._cbzGroupHidden)) return true;
    if (g0 && !g0.visible && !g0._cbzFarcullHid) return true;
    return false;
  }
  // a store is a thousand units of stock: made in pieces (core/loop.js inPieces), and in the house when all of it is there
  function* planSteps(plan) {
    if (plan.built || isPlanDown(plan)) return;
    if (!plan.livedOnce) { plan.livedOnce = true; refreshWorld(plan); }
    const root = (plan.lot.building && plan.lot.building.group) ||
                 (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
    if (!root) return;
    const grp = new THREE.Group();
    grp.userData.storeGoods = plan.kind;
    grp.userData.dynamic = true;                 // never folded by core/batch.js
    plan.group = grp;
    const fix = new THREE.Group(); fix.name = "storegoods:fixtures";
    const goods = new THREE.Group(); goods.name = "storegoods:goods";
    grp.add(fix); grp.add(goods);
    plan.fixGroup = fix; plan.goodsGroup = goods;
    const kit = Kit(plan.FY);
    try { yield* drawFixtures(plan, kit); } catch (err) { /* a half-drawn fixture set still stands */ }
    yield;
    plan.meshes = kit.finish(fix);
    yield;
    plan.meshes = plan.meshes.concat(yield* drawStock(plan, goods));
    if (CBZ.readySteps) yield* CBZ.readySteps(grp, 1);
    root.add(grp);
    plan.cols = fixtureCols(plan);
    if (plan.cols.length && CBZ.colliders) {
      for (const c of plan.cols) c.ref = grp;
      if (CBZ.colliderAddMany) CBZ.colliderAddMany(plan.cols);          // (filed in place: a dirty mark filed the whole city again)
      else { for (const c of plan.cols) CBZ.colliders.push(c); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
    }
    plan.built = true;
  }
  function buildPlan(plan) { dropWork(plan); const it = planSteps(plan); while (!it.next().done) { /* at once */ } }
  let work = null, lead = null;          // the store in hand: { plan, J }; the one he comes to
  function dropWork(plan) {
    const w = work; if (!w || plan && w.plan !== plan) return;
    work = null; w.J.drop(); if (!w.plan.built && w.plan.group) { w.plan.built = true; w.plan.meshes = []; w.plan.group.traverse(function (o) { if (o.isMesh) w.plan.meshes.push(o); }); teardownPlan(w.plan); }
  }

  function teardownPlan(plan) {
    if (!plan.built) return;
    if (plan.group && plan.group.parent) plan.group.parent.remove(plan.group);
    for (const m of plan.meshes) {
      // fixture geometry is per store; a product's geometry and every material are shared
      if (m.isInstancedMesh) { try { m.dispose(); } catch (err) {} }
      else { try { m.geometry.dispose(); } catch (err) {} }
    }
    plan.prod = Object.create(null);
    plan.meshes = [];
    if (plan.cols.length && CBZ.colliders) {
      const set = new Set(plan.cols), C = CBZ.colliders;
      if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(set);
      else {
        let w = 0;
        for (let i = 0; i < C.length; i++) if (!set.has(C[i])) C[w++] = C[i];
        C.length = w;
        if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      }
    }
    plan.cols = [];
    plan.group = null; plan.fixGroup = null; plan.goodsGroup = null;
    plan.built = false;
  }
  function teardownAll() { dropWork(); for (let i = 0; i < PLANS.length; i++) teardownPlan(PLANS[i]); S.live.length = 0; }

  // one unit off the shelf and into a hand (bought, pocketed or carried to
  // the till): the front one goes, the column behind it stays
  function clearSlot(sl) {
    if (onShelf(sl) <= 0) return false;
    sl.left--; sl.held = (sl.held | 0) + 1;
    syncSlot(sl);
    return true;
  }

  CBZ.onUpdate(37.6, function (dt) {
    const g = CBZ.game;
    // Gang City's shelves stand only in Gang City; an island's (mounted by
    // world/island_shops.js through CBZ.storeGoodsMount) wherever money is real
    const econ = !!g && (CBZ.economyMode ? CBZ.economyMode(g.mode) : g.mode === "city");
    const cityOn = econ && (CBZ.cityArenaLive ? CBZ.cityArenaLive() : (g.mode === "city"));
    if (!econ) { if (S.live.length) teardownAll(); for (const p of PLANS) if (p.till) p.till.dropAll(); return; }
    if (!PLANS.length && !LATE.length) return;
    ledgersTick(dt);
    if (S.live.length) {
      const night = CBZ.nightAmount == null ? 0 : CBZ.nightAmount;
      LIT.value = 0.12 + 0.42 * Math.max(0, Math.min(1, night));
    }
    S.closeT = (S.closeT || 0) - dt;
    if (S.closeT <= 0) { S.closeT = 0.1; const E = CBZ.sight ? CBZ.sight() : null; if (E) for (const p of S.live) if (p.fine && p.built && (p.off || 0) < 9) nearer(p, E); }
    S.scanT -= dt;
    if (S.scanT > 0) return;
    S.scanT = 0.4;
    const P = CBZ.player;
    if (!P) return;
    if (!S.refreshed) { S.refreshed = true; for (let i = 0; i < PLANS.length; i++) refreshWorld(PLANS[i]); }
    // how far the shell is from him, or from the lens; and where he will be when a store has been made
    const px = P.pos.x, pz = P.pos.z, E = CBZ.sight ? CBZ.sight() : null, w0 = S.was, moved = w0 && Math.hypot(px - w0.x, pz - w0.z) < 25, vx = moved ? (px - w0.x) / 0.4 : 0, vz = moved ? (pz - w0.z) / 0.4 : 0;
    S.was = { x: px, z: pz };
    const off = function (p, x, z) { const b = p.lot && p.lot.building || {}, a = p._island ? 0 : 1; return a && !b.frameYaw ? Math.hypot(Math.max(0, Math.abs(x - p.cx) - (b.w || 16) / 2), Math.max(0, Math.abs(z - p.cz) - (b.d || 16) / 2)) : Math.max(0, Math.hypot(x - p.cx, z - p.cz) - Math.min(b.w || 16, b.d || 16) / 2); };
    if (lateJ) {                                                      // (and of those not planned yet, the one he comes to is next)
      let i = -1, bd = 60;
      for (let k = 0; k < LATE.length; k++) { const d = goal(LATE[k].building) ? 0 : Math.hypot(LATE[k].cx - px, LATE[k].cz - pz); if (d < bd) { bd = d; i = k; } }
      if (i >= 0) { if (i > 0) LATE.unshift(LATE.splice(i, 1)[0]); lateJ.first(0, bd < 24 ? -1 : 0); }
    }
    const near = [], quick = Math.hypot(vx, vz) > 26 || P._aircraft && P.pos.y > 20;
    for (let i = 0; i < PLANS.length; i++) {
      const p = PLANS[i];
      if (!p._island && !cityOn) continue;
      if (Math.abs(p.cx - px) > 180 || Math.abs(p.cz - pz) > 180) continue;
      const d = p.off = E ? Math.min(off(p, px, pz), Math.hypot(off(p, E.x, E.z), Math.max(0, E.y - (P.pos.y || 0) - 9))) : off(p, px, pz);
      const s2 = quick ? d : Math.min(d, off(p, px + vx * 2.5, pz + vz * 2.5) + 6, off(p, px + vx * 1.2, pz + vz * 1.2) + 3);
      if (s2 < LIVE_R) p.early = false; else if (goal(p.lot.building)) p.early = true;        // (he runs straight at it: begun from afar, and kept till he is there)
      if (s2 > (p.early ? VEIL.far + 51 : p.built ? LIVE_R + 10 : quick ? -1 : LIVE_R) || isPlanDown(p)) continue;
      near.push([s2, p]);
    }
    near.sort(function (a, b) { return (goal(b[1].lot.building) ? 1 : 0) - (goal(a[1].lot.building) ? 1 : 0) || a[0] - b[0]; });      // (the one he is making for, then the nearest)
    if (near.length > MAX_LIVE) near.length = MAX_LIVE;
    const want = near.map(function (r) { return r[1]; }); lead = want[0] || null;
    const day = today();
    if (work && near.length) { const r = CBZ.roomRank ? CBZ.roomRank(near[0][1].lot.building, near[0][1].off) : null; if (r != null) work.J.first(0, r); }      // (the store he comes to is before the street's officers and clerks; another in hand is got out of its way)
    if (work && (work.J.done || want.indexOf(work.plan) < 0)) { if (work.J.done) work = null; else dropWork(); }
    for (let i = 0; i < PLANS.length; i++) {
      const p = PLANS[i];
      if (want.indexOf(p) < 0) {
        if (!p.built) continue;
        // (never in his sight: only once the painting is back in its windows, or the house is gone)
        if (p.off > VEIL.far + 1 || Math.abs(p.cx - px) > 180 || Math.abs(p.cz - pz) > 180 || isPlanDown(p)) teardownPlan(p); else want.push(p);
        continue;
      }
      if (p.built) {
        // the day turned while the store stood: the shelves are faced up again
        for (const name in p.prod) {
          const pr = p.prod[name];
          if (pr.day === day) continue;
          pr.day = day;
          for (const sl of pr.slots) syncSlot(sl);
        }
        p.group.visible = p.off < SHOW_R;            // (built is not drawn: past that its windows are a painting)
      }
    }
    if (!work) for (let i = 0; i < near.length; i++) {
      const p = near[i][1]; if (p.built) continue;
      if (CBZ.inPieces) work = { plan: p, J: CBZ.inPieces(planSteps(p), { name: "shelves", near: true, ms: function () { const q = lead && goal(lead.lot.building) ? lead : p; return CBZ.roomPace ? CBZ.roomPace(q.lot.building, q.off) : 4; } }) };
      else buildPlan(p);
      break;
    }
    S.live = want;
  });
  // (its glass is cleared when the goods are on the shelves: city/fitout.js)
  if (CBZ.roomPart) CBZ.roomPart(dueAt, function (at, b, lot, k) {
    if (k > 0) return;
    for (const l of LATE.slice()) {                                 // (a phone plans them one after another: this one is next)
      const h = l.building || {};
      if (b ? h === b || h.group && h.group === b.group : Math.abs(at.x - (h.ox != null ? h.ox : l.cx)) < (h.w || 16) / 2 && Math.abs(at.z - (h.oz != null ? h.oz : l.cz)) < (h.d || 16) / 2) planOwed(l);
    }
    for (let i = 0; i < PLANS.length; i++) {
      const p = PLANS[i], h = p.lot && p.lot.building || {}; if (p.built || isPlanDown(p)) continue;
      if (b ? h !== b && (!h.group || h.group !== b.group) : Math.abs(at.x - p.cx) > (h.w || 16) / 2 || Math.abs(at.z - p.cz) > (h.d || 16) / 2) continue;
      p.off = 0; if (!S.refreshed) refreshWorld(p);
      if (work && work.plan === p && !work.J.done) { work.J.finish(); work = null; } else buildPlan(p);
      if (p.built && p.group) { p.group.visible = true; if (S.live.indexOf(p) < 0) S.live.push(p); }
    }
  });
  /* ITS ARTICLES, A PIECE AT A TIME, for whoever is about to ask where its shelves stand (city/fitout.js, before it plans the room:
     CBZ.storeGoodsRects planned the whole store in that one step, every article of a trade nobody had seen yet modelled in it). */
  CBZ.storeGoodsAhead = function* (b) {
    const i = b && b.group ? LATE.findIndex(function (l) { return l.building && l.building.group === b.group; }) : -1; if (i < 0) return;
    const lot = LATE[i]; LATE.splice(i, 1); let done = false;
    try {
      for (const n of stockOf(lot)) { if (CBZ.itemAssetBakeSteps) try { yield* CBZ.itemAssetBakeSteps(n, { lod: 0.5 }); } catch (err) { /* it has no model: protoOf says so */ } yield; protoOf(n); yield; }
      done = true; planNow(lot);
    } finally { if (!done) { LATE.unshift(lot); lateOn(); } }        // (let go of half way: it waits in the line again)
  };
  function dueAt(b) {
    // (a shop still in the line is no shop without goods: its glass cleared on bare walls, and the shelves came after)
    for (let i = 0; i < LATE.length; i++) { const h = LATE[i].building; if (h && (h === b || h.group && h.group === b.group)) return 2; }
    for (const l of SHOELESS) { const h = l.building; if (h && (h === b || h.group && h.group === b.group)) return true; }        // (its shoes are still on the way)
    for (let i = 0; i < PLANS.length; i++) {
      const p = PLANS[i], h = p.lot && p.lot.building; if (!h || h !== b && h.group !== b.group || isPlanDown(p)) continue;
      if (p.built) { if (CBZ.groupLinked && !CBZ.groupLinked(p.group)) return true; continue; }
      return p.off == null ? true : p.off < LIVE_R + 10 || p.early ? 2 : false;
    }
    return false;
  }
  if (CBZ.onBuildingDown) CBZ.onBuildingDown(function (lot, b, realB) {
    const sameB = function (b1, b2) { return b1 && b2 && (b1 === b2 || (Math.abs((b1.ox || 0) - (b2.ox || 0)) < 0.05 && Math.abs((b1.oz || 0) - (b2.oz || 0)) < 0.05)); };
    const refB = realB || b || (lot && lot.building);
    for (let i = 0; i < PLANS.length; i++) {
      const p = PLANS[i];
      const pb = p.lot && p.lot.building;
      const match = (lot && p.lot === lot) || (pb && (sameB(pb, b) || sameB(pb, realB))) ||
        (refB && Math.abs(p.cx - (refB.ox != null ? refB.ox : (lot ? lot.cx : 0))) <= (refB.w || 16) * 0.5 + 2 &&
          Math.abs(p.cz - (refB.oz != null ? refB.oz : (lot ? lot.cz : 0))) <= (refB.d || 16) * 0.5 + 2) ||
        isPlanDown(p);
      if (match) {
        dropWork(p); if (p.built) teardownPlan(p);
        const li = S.live.indexOf(p); if (li >= 0) S.live.splice(li, 1);
      }
    }
  });

  /* ---- AN ISLAND SHOP'S SHELVES ---------------------------------------------
     CBZ.storeGoodsMount(lot) -> { plan, dispose } | null
       lot: { kind, cx, cz, building: { shop: { kind }, localDoor {nx, nz} (the
       INWARD normal, building-local), w, d, wt, floorTops (local), group,
       clearFloorPoint(lx, lz, pad), counterLocal {x, z, w, d}, planHints
       { wallStart, backKeep, tables, lanes }, vendor (the clerk who watches) } }
       The same plan, fixtures, goods and verbs as a Gang City store, stood
       and torn down by the same tick; dispose takes it out for good (its
       island leaving). */
  /* A FILLING STATION'S STORE (world/fuel_station.js, opts.realGoods) is a
     wide, shallow room with its door in the long glass front: the planner's
     walls-and-lanes layout (a door in a short wall, lanes running deep) has
     no room in it. So the station's floor is laid out here, FIXED, the way a
     forecourt store is: the reach-in coolers and the coffee bar along the
     back wall, a run of shelving after them, a gondola down the middle
     parallel to the glass, the hot case on the counter. The frame turns a
     quarter so "in" runs along the room (from the far end to the counter) and
     the counter's customer side is the planner's own. Everything on it is a
     real catalog item: take it, pay at the counter, or walk out with it.
       CBZ.storeGoodsStation(lot, shopFloor) -> the shim lot (lot.building.goodsShim)
     The city's landmass pass and CBZ.storeGoodsPlan plan the shim in the
     lot's place. */
  function shimOf(lot) { return (lot && lot.building && lot.building.goodsShim) || lot; }
  CBZ.storeGoodsStation = function (lot, sf) {
    if (!lot || !lot.building || !sf || !sf.group || !THREE) return null;
    if (lot.building.goodsShim) return lot.building.goodsShim;
    const WT = sf.wall || 0.25, iw = sf.x1 - sf.x0, id = sf.z1 - sf.z0;
    const cx = (sf.x0 + sf.x1) / 2, cz = (sf.z0 + sf.z1) / 2;
    const halfIn = iw / 2 + WT, Ti = id / 2;
    const K = { x: sf.counter.x - cx, z: sf.counter.z - cz, w: sf.counter.w, d: sf.counter.d };
    const cIn = K.x + halfIn, hIn = K.w / 2;
    const g0 = WT + 0.3, g1 = cIn - hIn - 1.25;
    if (g1 - g0 < 2 * BAY) return null;
    const sub = new THREE.Group();
    sub.name = "station-shop-floor";
    sub.position.set(cx, 0, cz);
    sf.group.add(sub);
    // the back wall (+lat): coolers first, the coffee bar, shelving to the counter aisle
    const L = g1 - g0;
    const nc = Math.max(2, Math.min(Math.floor(L / BAY) - 1, Math.round(L * 0.45 / BAY)));
    const cooler = { s: 1, d0: g0, d1: g0 + nc * BAY, doors: Math.max(2, Math.floor(nc * BAY / 0.76)) };
    let d = cooler.d1, coffee = null;
    if (g1 - d >= 3 * BAY) { coffee = { s: 1, d0: d, d1: d + 2 * BAY }; d = coffee.d1; }
    const runs = [];
    const nb = Math.floor((g1 - d) / BAY + 1e-6);
    if (nb >= 1) runs.push({ s: 1, d0: d, d1: d + nb * BAY, bays: nb });
    // a gondola down the middle, parallel to the glass: 1.1 m to the coolers'
    // doors, the wide aisle in front of it along the glass from the door
    const c = Ti - COOL.deep - 1.1 - GOND.half;
    const lanes = [];
    const a0 = g0 + 0.2, a1 = g1 - 0.2;
    if (a1 - a0 >= 2.4 && c - GOND.half > -Ti + 1.2) {
      if (a1 - a0 > 6.5) {
        const seg = (a1 - a0 - 1.4) / 2;
        lanes.push({ c: c, d0: a0, d1: a0 + seg }, { c: c, d0: a1 - seg, d1: a1 });
      } else lanes.push({ c: c, d0: a0, d1: a1 });
    }
    const shim = {
      kind: "gas", cx: lot.cx, cz: lot.cz, town: lot.town || null, station: true,
      building: {
        shop: { kind: "gas" }, group: sub, name: lot.building.name || null,
        localDoor: { x: -halfIn, z: 0, nx: 1, nz: 0 },
        w: iw + 2 * WT, d: id + 2 * WT, wt: WT, floorTops: [sf.fy - 0.05],
        counterLocal: K,
        fixedPlan: { runs: runs, lanes: lanes, cooler: cooler, coffee: coffee, warmerTop: sf.fy + 1.045 },
        where: "city",
      },
    };
    Object.defineProperty(shim.building, "vendor", { get: function () { return lot.building ? lot.building.vendor : null; } });
    lot.building.goodsShim = shim;
    /* WHAT ITS GLASS SHOWS FROM THE ROAD. Every other store has a painted room in its windows till its goods stand; a
       station's glass is clear and its shop is lit, an empty white box till 36 m, where the shelves came at once (a hundred
       and twenty points of a phone's picture, seen at (431,-2355), 2026-12-23). Its cooler and its shelving stand in it as
       plain blocks from the start, off the same plan, and give way to the goods (world/far_stand.js). */
    const U = THREE.BufferGeometryUtils, merge = U && (U.mergeBufferGeometries || U.mergeGeometries);
    if (CBZ.farStand && merge) try {
      const parts = [], C = new THREE.Color();
      const block = function (d0, d1, c, half, h, hex) {
        const g = new THREE.BoxGeometry(d1 - d0, h, half * 2); g.translate(-halfIn + (d0 + d1) / 2, sf.fy + h / 2, c);
        const n = g.attributes.position.count, col = new Float32Array(n * 3); C.setHex(hex);
        for (let i = 0; i < n; i++) { col[i * 3] = C.r; col[i * 3 + 1] = C.g; col[i * 3 + 2] = C.b; }
        g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.deleteAttribute("uv"); parts.push(g);
      };
      block(cooler.d0, cooler.d1, Ti - COOL.deep / 2, COOL.deep / 2 - 0.02, 2.1, 0x74746c);
      if (coffee) block(coffee.d0, coffee.d1, Ti - 0.3, 0.28, 1.3, 0x8a8378);
      for (const r of runs) block(r.d0, r.d1, Ti - 0.25, 0.22, 2.0, 0xb4b0a6);
      for (const l of lanes) block(l.d0, l.d1, l.c, GOND.half - 0.03, 1.45, 0xbdbab1);
      const S0 = CBZ.farStand.open("shelves@" + Math.round(lot.cx) + "," + Math.round(lot.cz));
      // (an instanced mesh of one: no batch pass folds it into the station; and it parks with the station, it is no horizon)
      const im = new THREE.InstancedMesh(merge(parts, false), S0.wear(new THREE.MeshBasicMaterial({ vertexColors: true }), "far"), 1);
      im.setMatrixAt(0, new THREE.Matrix4()); im.name = "station-shelves-far"; sub.add(S0.add(im)); delete im.userData.farLod; delete im.userData.dynamic;
      S0.real(function () { const p = BY_LOT.get(shim) || BY_LOT.get(lot); return !!(p && p.built && p.group && p.group.visible); });
    } catch (e) { console.error("[station shelves]", e); }
    return shim;
  };

  CBZ.storeGoodsMount = function (lot) {
    if (!lot || !lot.building || !lot.building.group) return null;
    let p = null;
    try { p = planLot(lot); } catch (err) { console.error("[storegoods island]", err); p = null; }
    if (!p) return null;
    p._island = true;
    PLANS.push(p);
    return {
      plan: p,
      dispose: function () {
        if (p.till) { p.till.dropAll(); if (p.till.clerk && p.till.clerk.standDown) p.till.clerk.standDown(); }
        dropWork(p); teardownPlan(p);
        const i = PLANS.indexOf(p); if (i >= 0) PLANS.splice(i, 1);
        const k = S.live.indexOf(p); if (k >= 0) S.live.splice(k, 1);
        BY_LOT.delete(lot);
      },
    };
  };

  /* ============================================================
     4. THE VERBS — one zone, every store in the city
     ============================================================ */
  /* WHAT YOUR HAND REACHES. The nearest column is the card's [E]; and (a
     shelf bay is a stack of boards: a product over or under another's
     columns is never the nearest) the nearest column of every OTHER product
     in reach (up to seven) is on the wheel (Q, or a tap on a phone): stood
     at a bay you can take anything on it. */
  const _altBy = new Map();
  const handPoint = new THREE.Vector3();
  function nearestSlot(px, pz) {
    let best = null, bd = REACH;
    _altBy.clear();
    for (let i = 0; i < S.live.length; i++) {
      const p = S.live[i];
      if (!p.built) continue;
      if (Math.abs(p.cx - px) > 40 || Math.abs(p.cz - pz) > 40) continue;
      if (p.fromWorld) {
        const b = p.lot.building, y = CBZ.player?.pos?.y;
        handPoint.set(px, Number.isFinite(y) ? y : 0, pz).applyMatrix4(p.fromWorld);
        if (Math.abs(handPoint.x) >= b.w / 2 || Math.abs(handPoint.z) >= b.d / 2 ||
            handPoint.y < p.FY - 1 || handPoint.y > p.FY + (b.FH || 3.2) - 0.24) continue;
      }
      for (let k = 0; k < p.slots.length; k++) {
        const sl = p.slots[k];
        // Out-of-reach columns need neither a shortage nor a daily restock
        // lookup. Keep empty columns available to return an item in hand.
        const dx = sl.x - px, dz = sl.z - pz, d2 = dx * dx + dz * dz;
        if (d2 >= REACH * REACH) continue;
        const stocked = onShelf(sl) > 0;
        if (!stocked && !(sl.held > 0)) continue;
        const d = Math.sqrt(d2);
        if (d < bd) { bd = d; best = sl; }
        if (stocked) { const q = _altBy.get(sl.name); if (!q || d < q.d) _altBy.set(sl.name, { sl: sl, d: d }); }
      }
      // the counter, while something of this store is in your hands
      const pa = p.payAt;
      if (pa && p.till && p.till.held.length) {
        if (pa.byClerk) { const v = p.till.clerk && p.till.clerk.body(); if (v) { pa.x = v.pos.x; pa.z = v.pos.z; } }
        const d = Math.hypot(pa.x - px, pa.z - pz) - 0.8;          // (a counter is reached across)
        if (d < bd) { bd = d; best = pa; }
      }
    }
    if (best && !best.pay) {
      const alts = [];
      _altBy.forEach(function (q, name) { if (name !== best.name) alts.push(q); });
      alts.sort(function (a, c) { return a.d - c.d; });
      best._alts = alts.slice(0, 7).map(function (q) { return q.sl; });
    }
    return best;
  }
  function altOf(t, i) { const a = t && !t.pay && t._alts ? t._alts[i] : null; return a && onShelf(a) > 0 ? a : null; }

  function priceOf(name) { const e = econ(); return (e && e.buyPrice) ? e.buyPrice(name) : 0; }
  function note(t, s) { if (CBZ.city && CBZ.city.note) CBZ.city.note(t, s); }

  /* THE ONE UNIT, IN THE HAND (systems/verbs_pickup.js). A product's stock
     is one InstancedMesh, so the unit you take is stood up as its own little
     object (the same baked model, the same unit transform) for the length of
     the reach: the hand closes on it, it comes off the shelf in the hand, and
     on that grab frame its instance goes to zero. The stand-up is hidden (the
     shelf still draws the unit) until the hand has it. */
  function slotObject(sl) {
    const p = sl.plan, P = protoOf(sl.name, sl.form), u = frontUnit(sl);
    const parent = p && (p.goodsGroup || p.group);
    if (!P || !parent || !u) return null;
    const g = new THREE.Group();
    g.position.set(u.lx, u.ly, u.lz);
    g.rotation.set(0, u.yaw, 0);
    g.add(new THREE.Mesh(P.geo, mats().stock));
    g.visible = false;
    parent.add(g);
    return g;
  }
  function byHand(sl, then) {
    if (sl._taking) return;
    const V = CBZ.verbs;
    const obj = V && V.pickup ? slotObject(sl) : null;
    if (!obj) { then(); return; }
    sl._taking = true;
    V.pickup(CBZ.player, obj, {
      onTaken: function () { sl._taking = false; then(); },
      onDone: function () { sl._taking = false; if (obj.parent) obj.parent.remove(obj); },
    });
  }

  // (the harness's straight purchase: the unit off the shelf, paid for)
  function buySlot(sl) {
    if (!sl || onShelf(sl) <= 0 || sl._taking || !CBZ.cityShopAcquire) return;
    if (!CBZ.cityShopAcquire(sl.lot, sl.name, 1, null)) return;
    byHand(sl, function () { if (clearSlot(sl)) sl.held--; });
  }

  /* THE SHELF IS A REAL SHOP'S SHELF. You take the unit off it (it is in
     your hand, the shelf a gap) and you PAY at the counter, or put it back.
     What you are holding is the store's ledger, the one every shop keeps
     (city/shopfloor.js CBZ.shopFloor.till): head for the door with it and
     the clerk says so (an island clerk comes out from behind his counter to
     stand in the doorway); walk out with it and it is stolen — in your bag,
     the clerk calls it in, the goods are hot. The same law as the gun store,
     the pawn shop, the jeweller and the outfitter: one theft system. */
  function ledgerOf(p) {
    if (p.till) return p.till;
    const SF = CBZ.shopFloor, b = p.lot.building, F = p.F;
    if (!SF || !SF.till || !F) return null;
    // the room in the world (quarter turns: the corners' box is the room)
    const cs = [[0, -F.halfTan], [2 * F.halfIn, -F.halfTan], [0, F.halfTan], [2 * F.halfIn, F.halfTan]].map(function (c) {
      const w = p.toWorld(F.x(c[0], c[1]), p.FY, F.z(c[0], c[1])); return { x: w.x, z: w.z };
    });
    const box = { x0: Math.min.apply(null, cs.map(function (c) { return c.x; })), x1: Math.max.apply(null, cs.map(function (c) { return c.x; })),
      z0: Math.min.apply(null, cs.map(function (c) { return c.z; })), z1: Math.max.apply(null, cs.map(function (c) { return c.z; })) };
    const dw = p.toWorld(F.x(0.3, 0), p.FY, F.z(0.3, 0));
    const door = { x: dw.x, z: dw.z };
    // where you pay: the customer's side of the counter, else by the clerk
    if (p.K) {
      const q = p.toWorld(F.x(p.K.cIn - p.K.hIn - 0.45, p.K.cLat), p.FY, F.z(p.K.cIn - p.K.hIn - 0.45, p.K.cLat));
      const cy = q.y + 0.98;
      p.payAt = { plan: p, pay: true, x: q.x, y: cy, ay: cy, ar: 0.14, z: q.z };
    } else {
      const cy = dw.y + 0.98;
      p.payAt = { plan: p, pay: true, x: door.x, y: cy, ay: cy, ar: 0.14, z: door.z, byClerk: true };
    }
    const clerk = b.clerkPost && SF.postedClerk
      ? SF.postedClerk({ post: b.clerkPost, b: b.clerkB, via: b.clerkVia, door: b.clerkDoor, armed: null })
      : SF.cityClerk(p.lot);
    p.till = SF.till({
      clerk: clerk, where: b.where || (p._island ? "isle" : CBZ.cityPlaceKey ? CBZ.cityPlaceKey(p.lot) : "city"),
      inStore: function (x, z) { return x > box.x0 - 0.5 && x < box.x1 + 0.5 && z > box.z0 - 0.5 && z < box.z1 + 0.5; },
      nearDoor: function (x, z) { return Math.hypot(x - door.x, z - door.z) < 2.4; },
    });
    return p.till;
  }
  function itemOf(sl) {
    const lot = sl.plan.lot, name = sl.name;
    return {
      name: name, price: priceOf(name), slot: sl,
      // rung up: the goods in your bag the way the counter menu hands them over
      onPay: function () { sl.held = Math.max(0, (sl.held | 0) - 1); if (CBZ.cityShopAcquire) CBZ.cityShopAcquire(lot, name, 1, { free: true, bought: true }); },
      onSteal: function () { sl.held = Math.max(0, (sl.held | 0) - 1); if (CBZ.shopNight) CBZ.shopNight.took(lot, name, 1); if (CBZ.cityShopAcquire) CBZ.cityShopAcquire(lot, name, 1, { free: true }); },
      // back on the shelf (put back, or you went down with it)
      onReturn: function () { restoreSlot(sl); },
    };
  }
  function restoreSlot(sl) {
    sl.held = Math.max(0, (sl.held | 0) - 1);
    if (onShelf(sl) < sl.units.length) sl.left++;
    syncSlot(sl);
  }
  function takeSlot(sl) {
    if (!sl || onShelf(sl) <= 0 || sl._taking) return;
    const T = ledgerOf(sl.plan);
    if (!T) return;
    // one store's goods in your hands at a time: the last store's go back
    for (const q of PLANS) if (q !== sl.plan && q.till && q.till.held.length) q.till.dropAll();
    byHand(sl, function () {
      if (!clearSlot(sl)) return;
      T.hold(itemOf(sl));
      if (CBZ.sfx) CBZ.sfx("pickup");
    });
  }
  function putBack(sl) {
    const T = sl && sl.plan && sl.plan.till;
    if (!T) return;
    const it = T.holding(sl);
    if (!it) return;
    T.release(it);
    it.onReturn();
  }
  function payAt(p) {
    const T = p && p.till;
    if (!T || !T.held.length) return;
    // nobody behind the counter at all: the money is left by the till
    const nobody = !T.clerk || !T.clerk.body();
    T.pay(nobody);
  }
  // the ledger's turn: every store whose goods are in your hands
  function ledgersTick(dt) {
    for (let i = 0; i < PLANS.length; i++) {
      const p = PLANS[i];
      if (!p.till) continue;
      if (p.till.held.length || (p.till.clerk && p.till.clerk.out && p.till.clerk.out())) p.till.tick(dt);
      if (p.till.clerk && p.till.clerk.tick) p.till.clerk.tick(dt);
    }
  }

  const I = CBZ.interactions;
  if (I && I.registerZone) {
    I.registerZone({
      id: "zone-store-goods", kind: "storegoods", prio: 8, driving: false, islands: true, thumb: true, near: 2.4,
      find: function (px, pz) {
        const g = CBZ.game;
        if (!g || !(CBZ.economyMode ? CBZ.economyMode(g.mode) : g.mode === "city") || CBZ.cityMenuOpen) return null;
        return nearestSlot(px, pz);
      },
      options: [
        {
          id: "storegoods-pay", slot: "e", prio: 8,
          label: function (t) { return "Pay " + fmt$(t.plan.till.total()); },
          canShow: function (t) { return !!(t && t.pay && t.plan.till && t.plan.till.held.length); },
          onSelect: function (t) { payAt(t.plan); },
        },
        {
          id: "storegoods-take", slot: "e",
          label: function (t) { return t && t.name ? "Take " + fmt$(priceOf(t.name)) : "Take"; },
          canShow: function (t) { return !!(t && !t.pay && onShelf(t) > 0); },
          onSelect: function (t) { takeSlot(t); },
        },
        {
          id: "storegoods-putback", slot: "j", thumb: true,
          label: "Put back",
          canShow: function (t) { return !!(t && !t.pay && t.held > 0 && t.plan.till?.holding(t)); },
          onSelect: function (t) { putBack(t); },
        },
      ].concat([0, 1, 2, 3, 4, 5, 6].map(function (i) {
        // the other products in reach on the same bay (nearestSlot's _alts):
        // wheel rows, never keys
        return {
          id: "storegoods-take-alt" + i, wheel: true,
          label: function (t) { const a = altOf(t, i); return a ? "Take " + a.name + " " + fmt$(priceOf(a.name)) : "Take"; },
          canShow: function (t) { return !!altOf(t, i); },
          onSelect: function (t) { const a = altOf(t, i); if (a) takeSlot(a); },
        };
      })),
    });
    if (I.describe) I.describe("storegoods", function (t) {
      if (t && t.pay) return { label: "Counter" };
      return { label: t.name, note: fmt$(priceOf(t.name)), thumb: t.name + "  " + fmt$(priceOf(t.name)) };
    });
  }

  /* ============================================================
     5. PUBLIC HOOKS
     ============================================================ */
  // the names actually standing in this store (city/shops.js: what a clerk
  // hands over the counter is the rest of his stock)
  CBZ.cityGoodsLive = function (lot) {
    const p = lot && BY_LOT.get(shimOf(lot));
    return p ? p.names : null;
  };
  // his shelves as they are now (city/nightgoods.js: something did not come, or has)
  CBZ.storeGoodsSync = function (lot) { const p = lot && BY_LOT.get(shimOf(lot)); if (p) for (const sl of p.slots) syncSlot(sl); };
  // every product column standing in this store, in world coords, with the
  // board it stands on (probes: can a hand reach it?)
  CBZ.cityStoreGoodsSlots = function (lot) {
    const p = lot && BY_LOT.get(shimOf(lot));
    if (!p) return null;
    if (!p.worldFresh) refreshWorld(p);
    return p.slots.map(function (sl) { return { name: sl.name, x: +sl.x.toFixed(2), y: +sl.y.toFixed(2), z: +sl.z.toFixed(2), left: onShelf(sl) }; });
  };
  // the boards goods stand on, in world coords (tools / tripods)
  CBZ.cityStoreGoodsShelves = function (lot) {
    const p = lot && BY_LOT.get(shimOf(lot));
    if (!p) return null;
    return p.boards.map(function (bo) {
      return { x: bo.wx, y: bo.wy, z: bo.wz, top: bo.y, fx: bo.wfx, fz: bo.wfz, island: bo.kind !== "wall", kind: bo.kind };
    });
  };
  // the fit-out's occupancy ledger: building-local footprints of every fixture
  // this file stands in a shell (fitout_work.js keeps its plant, bin, stockroom
  // and set pieces out of them instead of re-deriving the layout).
  CBZ.storeGoodsRects = function (b) { if (LATE.length && b && b.group) for (const l of LATE) if (l.building && l.building.group === b.group) { planOwed(l); break; } return (b && b.group && RECTS.get(b.group)) || null; };
  CBZ.cityGoodsLot = function (kind) {
    for (let i = 0; i < PLANS.length; i++) if (!kind || PLANS[i].kind === kind) return PLANS[i].lot;
    return null;
  };
  // headless / harness handle: buy a named unit off the nearest live store
  CBZ.cityGoodsBuy = function (name) {
    for (let i = 0; i < S.live.length; i++) {
      const p = S.live[i];
      for (let k = 0; k < p.slots.length; k++) {
        const sl = p.slots[k];
        if (sl.name === name && onShelf(sl) > 0) { buySlot(sl); return true; }
      }
    }
    return false;
  };
  // the lab's handle (tools/lab/storeshelf.js): stand a mounted plan up now,
  // with no player and no tick, so a turntable can photograph a shop floor
  CBZ.storeGoodsNearer = function (eye) { for (const p of PLANS.concat(S.live)) if (p.fine && p.built) nearer(p, eye); };       // (the lab: no loop runs there)
  CBZ.storeGoodsBuildNow = function (plan) {
    if (!plan) return false;
    refreshWorld(plan);
    buildPlan(plan);
    if (plan.goodsGroup) plan.goodsGroup.visible = true;
    return !!plan.built;
  };
  CBZ.cityStoreGoodsAudit = function () {
    let shelves = 0, slots = 0, standing = 0, goods = 0, meshes = 0;
    const kinds = {};
    for (let i = 0; i < PLANS.length; i++) {
      const p = PLANS[i];
      shelves += p.boards.length;
      slots += p.slots.length;
      goods += p.units;
      kinds[p.kind] = (kinds[p.kind] | 0) + 1;
      for (let k = 0; k < p.slots.length; k++) standing += onShelf(p.slots[k]);
      if (p.group) p.group.traverse(function (m) { if (m.isMesh) meshes++; });
    }
    return { stores: PLANS.length, kinds: kinds, shelves: shelves, slots: slots, standing: standing,
             goods: goods, meshes: meshes, live: S.live.length };
  };
  CBZ.cityStoreGoodsNear = function () {
    const P = CBZ.player;
    if (!P) return null;
    let best = null, bd = 1e9;
    for (let i = 0; i < PLANS.length; i++) {
      const d = Math.hypot(PLANS[i].cx - P.pos.x, PLANS[i].cz - P.pos.z);
      if (d < bd) { bd = d; best = PLANS[i]; }
    }
    if (!best) return null;
    let standing = 0, mesh = 0;
    for (let k = 0; k < best.slots.length; k++) standing += onShelf(best.slots[k]);
    if (best.group) best.group.traverse(function (m) { if (m.isMesh) mesh++; });
    return { kind: best.kind, dist: Math.round(bd * 10) / 10, names: best.names.slice(),
             shelves: best.boards.length, runs: best.runs.length, lanes: best.lanes.length,
             cooler: !!best.cooler, coffee: !!best.coffee, warmer: !!best.warmer,
             slots: best.slots.length, standing: standing, units: best.units, tris: best.tris,
             meshes: mesh, built: !!best.built };
  };
})();
