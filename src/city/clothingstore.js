/* ============================================================
   city/clothingstore.js — THE WALK-IN CLOTHING STORE: the rack IS
   the wardrobe.

   Civilians spawn plain (white tee, blue jeans), so a LOOK is something you
   go and get, and this is where. Everything on the floor is stock: walk up
   to a garment or a dressed form and TAKE it (it is in your hands), try it
   on at the full-length mirror or in the fitting room, and PAY at the
   counter. Walk out with it unpaid and it is a theft, through the one shop
   ledger every store keeps (city/shopfloor.js CBZ.shopFloor.till). At the mirror you
   also change into what you own, piece by piece, and take the tuxedo off its form.

   ONE FILE, EVERY STORE: Gang City's outfitter is one instance; every island
   outfitter and tailor (world/island_shops.js, CBZ.clothingStoreMount) is
   another. A tailor hangs suits, shirts, ties and trousers, fewer of them,
   on darker wood, at a tailor's prices.

   THE ROOM, built like a real menswear floor (2026-09-27 de-slop):
     • side walls: slatwall panels with face-out arms, one garment per arm,
       every garment a real cut silhouette on a real hanger (shirt with
       collar and placket, blazer with lapels over a shirt V, trousers on a
       clamp hanger, dresses on strap hangers, ties over a tie bar);
     • a double-sided slatwall spine down the middle when the room is deep;
     • three dressed display forms by the door, two more in the window under
       a ceiling track with spot heads (the only things that glow are the
       lamp lenses and the till screen);
     • a nesting table of folded stacks, the cash wrap dressed with the store
       fixture kit (cladding, worktop, till, card reader, bags);
     • a fitting room with solid partition walls, a curtain on a ceiling
       track, a bench and a hook, and the full-length mirror beside it.
   Every fixture merges through CBZ.storeFixtureKit (gunstore.js) into a
   handful of meshes per finish; the floor group only draws while you are in
   the shell, the window group only from the pavement in front of it.

   Stock + prices come from cityEcon.itemsByTag("clothing"); garment cut and
   colour come from CBZ.cityComposableSpec(visualId) so the rack shows the
   same colour the rig will wear. Buying routes through CBZ.city.spend →
   CBZ.cityGrantItem → CBZ.cityWear.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.onUpdate) return;
  const THREE = window.THREE;
  const g = CBZ.game;

  const RACK_REACH = 3.0;    // walk right up to a garment / form / mirror
  const RACK_DOT = 0.62;     // you act on the fixture you're LOOKING at
  const HERO_FORMS = 3;      // dressed forms that greet you at the door (the rest hang)
  const ARM_Y = 1.72;        // face-out arm height above the finished floor

  // Per-store variation comes off the LOT's own coordinates, never Math.random
  // in a build path: the world must be identical per seed on every client.
  function h01(x, z, salt) { return CBZ.hash01 ? CBZ.hash01(x, z, salt) : 0.5; }

  function econ() { return CBZ.cityEcon || null; }
  function num(v, d) { return (typeof v === "number" && isFinite(v)) ? v : d; }
  function fmt$(n) { n = Math.round(n || 0); return "$" + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function note(t, s) { if (CBZ.city && CBZ.city.note) CBZ.city.note(t, s); }
  function e_buy(name) { const e = econ(); return (e && e.buyPrice) ? e.buyPrice(name) : 0; }

  // ============================================================
  //  CATALOG → which visualIds hang on the runs vs ride a display form.
  //  The forms show complete looks selected by the shop and lot. The
  //  runs carry everything else, grouped by slot and sorted by colour so a
  //  run reads as a buyer's edit instead of a bin.
  // ============================================================
  const SLOT_ORDER = ["shirt", "neck", "legs", "jacket", "dress", "outfit"];
  function hueOf(hex) {
    const r = ((hex >> 16) & 255) / 255, gr = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255;
    const mx = Math.max(r, gr, b), mn = Math.min(r, gr, b), d = mx - mn;
    if (d < 0.06) return -1 + (1 - mx);
    let h;
    if (mx === r) h = ((gr - b) / d + 6) % 6;
    else if (mx === gr) h = (b - r) / d + 2;
    else h = (r - gr) / d + 4;
    return h / 6;
  }
  // what a TAILOR stocks: the cut pieces (lookOf's types), not the streetwear
  const TAILORED = { suit: 1, blazer: 1, tie: 1, bowtie: 1, collar: 1, trousers: 1 };
  function partitionStock(tailor, seed, lot) {
    const e = econ();
    let list = (e && e.itemsByTag) ? e.itemsByTag("clothing") : [];
    // (a shop with a trade of its own hangs its own: city/trades.js. A ski shop has no dinner jackets)
    const trade = lot && CBZ.shopTrade ? CBZ.shopTrade(lot, "clothing") : null;
    if (trade) { const own = e.stockFor("clothing", lot), L = list.filter(function (it) { return own.indexOf(it.name) >= 0; }); if (L.length >= 6) list = L; }
    const wall = [], jackets = [], tux = [];
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (!it || !it.visualId || !CBZ.cityComposableSpec) continue;
      const sp = CBZ.cityComposableSpec(it.visualId);
      if (!sp) continue;
      if (tailor && !sp.painted && !TAILORED[lookOf(it.visualId).type]) continue;
      if (tailor && sp.painted && sp.painted !== "tuxedo" && sp.painted !== "suit") continue;
      if (sp.painted === "tuxedo") { tux.push(it); continue; }   // the apex, sold at the mirror
      it._slot = sp.slot || "shirt";
      it._hue = hueOf(sp.color != null ? sp.color : 0x8a8f97);
      if (sp.slot === "jacket") jackets.push(it); else wall.push(it);
    }
    // Display complete, purchasable looks. The old jacket-only filter
    // excluded every suit, because suits fill the outfit slot.
    const edits = tailor ? [
      ["suit_31","suit_29","suit_33"], ["suit_30","suit_34","suit_32"],
    ] : [
      ["suit_29","chore_indigo","dress_wine"], ["suit_31","varsity_cream","suit_33"],
    ];
    const forms = [];
    for (const id of edits[seed < 0.5 ? 0 : 1]) {
      const index = wall.findIndex(it => it.visualId === id);
      if (index >= 0) forms.push(wall.splice(index, 1)[0]);
    }
    jackets.sort(function (a, b) { return (e_buy(b.name) - e_buy(a.name)) || (a.name < b.name ? -1 : 1); });
    while (forms.length < HERO_FORMS && jackets.length) forms.push(jackets.shift());
    wall.push(...jackets);
    wall.sort(function (a, b) {
      const ia = SLOT_ORDER.indexOf(a._slot), ib = SLOT_ORDER.indexOf(b._slot);
      const ra = ia < 0 ? 99 : ia, rb = ib < 0 ? 99 : ib;
      if (ra !== rb) return ra - rb;
      return (a._hue - b._hue) || (a.name < b.name ? -1 : 1);
    });
    return { wall, forms, tux: tux[0] || null };
  }

  // ============================================================
  //  WHAT A GARMENT IS. The composable spec's own draw() is a rig overlay
  //  (a 0.9 m torso block for every painted look), which is exactly the
  //  "coloured slab on a rail" read. The rack draws the CUT instead, from
  //  the same spec: its slot, its painted id and its colours.
  // ============================================================
  function lookOf(visualId) {
    const sp = CBZ.cityComposableSpec ? CBZ.cityComposableSpec(visualId) : null;
    const pr = (sp && sp.paintRec) || null, pc = (pr && pr.colors) || {};
    const c = pc.torso != null ? pc.torso : (sp && sp.color != null ? sp.color : 0x8a8f97);
    const L = { type: "tee", c: c, c2: pc.collar != null ? pc.collar : null,
                legs: pc.legs != null ? pc.legs : (sp && sp.legsHex != null ? sp.legsHex : null),
                shirt: 0xf1f2ec, neck: null, bow: false };
    const id = String(visualId || ""), paint = sp && sp.painted, slot = sp && sp.slot;
    if (paint === "suit" && CBZ.citySuitStyles?.[pr?.style]) {
      const st = CBZ.citySuitStyles[pr.style];
      L.type = "suit"; L.bow = !!st.tux; L.shirt = st.shirt || L.shirt;
      L.neck = st.tie; L.legs = st.legs ?? (st.tux ? 0x14151a : tone(c, -0.08));
      L.lapel = st.lapelCss?.startsWith("#") ? parseInt(st.lapelCss.slice(1), 16) : null;
      L.db = st.db; L.vest = st.vest === true ? tone(c, -0.15) : st.vest;
      L.square = st.square ?? !!(st.tux || st.vest || st.db || st.lapel === "shawl");
    } else if (paint) {
      if (paint === "tuxedo" || /tux/i.test((sp && sp.label) || "")) { L.type = "suit"; L.bow = true; L.legs = L.legs != null ? L.legs : c; }
      else if (paint === "suit") { L.type = "suit"; L.neck = tone(c, -0.35); L.legs = L.legs != null ? L.legs : c; }
      else if (paint === "waiter") { L.type = "suit"; L.bow = true; L.legs = c; }
      else if (paint === "pilot") { L.type = "pilot"; L.neck = 0x1a1c24; }
      else if (paint === "hoodie") L.type = "hoodie";
      else if (paint === "puffer") L.type = "puffer";
      else if (paint === "denim_jacket" || paint === "chore") L.type = "denim";
      else if (paint === "varsity") L.type = "varsity";
      else if (/^tracksuit/.test(paint)) { L.type = "track"; L.legs = c; }
      else if (paint === "coveralls") { L.type = "coveralls"; L.legs = c; }
      else if (paint === "chef") L.type = "chef";
      else if (paint === "dress" || paint === "sundress") L.type = "dress";
      else if (paint === "blouse") L.type = "blouse";
      else if (paint === "graphic_tee") L.type = "tee";
      else L.type = "jacket";
    } else if (slot === "legs") L.type = "trousers";
    else if (slot === "neck") L.type = id.indexOf("bow") >= 0 ? "bowtie" : "tie";
    else if (slot === "jacket") L.type = id.indexOf("bomber") >= 0 ? "bomber" : "blazer";
    else if (slot === "shirt") L.type = id.indexOf("collar") >= 0 ? "collar" : "tee";
    return L;
  }
  function tone(n, amt) {
    let r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
    if (amt > 0) { r += (255 - r) * amt; gg += (255 - gg) * amt; b += (255 - b) * amt; }
    else { r *= 1 + amt; gg *= 1 + amt; b *= 1 + amt; }
    return ((r | 0) << 16) | ((gg | 0) << 8) | (b | 0);
  }

  // ---- geometry cache: unit primitives + cut silhouettes (never disposed) ---
  const GEO = {};
  function unitBox() { return GEO.box || (GEO.box = new THREE.BoxGeometry(1, 1, 1)); }
  function unitCyl(ratio, seg) {
    const k = "cyl" + (ratio == null ? 1 : ratio).toFixed(3) + "_" + (seg || 10);
    return GEO[k] || (GEO[k] = new THREE.CylinderGeometry(ratio == null ? 1 : ratio, 1, 1, seg || 10));
  }
  function unitSph() { return GEO.sph || (GEO.sph = new THREE.SphereGeometry(1, 12, 8)); }
  function mirrorPts(p) { const o = []; for (let i = p.length - 1; i >= 0; i--) o.push([-p[i][0], p[i][1]]); return o; }
  function prismGeo(key, pts, depth, bevel) {
    if (GEO[key]) return GEO[key];
    const s = new THREE.Shape();
    s.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
    s.closePath();
    const gg = new THREE.ExtrudeGeometry(s, bevel
      ? { depth: depth, steps: 1, bevelEnabled: true, bevelSegments: 1, bevelSize: bevel, bevelThickness: bevel }
      : { depth: depth, steps: 1, bevelEnabled: false });
    gg.translate(0, 0, -depth / 2);
    gg.computeVertexNormals();
    return (GEO[key] = gg);
  }

  // ---- placing parts into a kit through an optional parent transform --------
  const _l = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
  const _p = new THREE.Vector3(), _s = new THREE.Vector3();
  function put(k, P, geo, col, kind, x, y, z, rx, ry, rz, sx, sy, sz) {
    _e.set(rx || 0, ry || 0, rz || 0); _q.setFromEuler(_e);
    _p.set(x || 0, y || 0, z || 0);
    _s.set(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz);
    _l.compose(_p, _q, _s);
    if (P) _l.premultiply(P);
    _l.premultiply(k.F);
    k.put(geo, _l, col, kind || "solid", false);
  }
  function bx(k, P, x, y, z, w, h, d, col, kind, rx, ry, rz) { put(k, P, unitBox(), col, kind, x, y, z, rx, ry, rz, w, h, d); }
  function cy(k, P, x, y, z, r, h, col, kind, rx, ry, rz, rTop, seg, sz) {
    put(k, P, unitCyl(rTop == null ? 1 : rTop / r, seg), col, kind, x, y, z, rx, ry, rz, r, h, sz == null ? r : r * sz);
  }
  function sph(k, P, x, y, z, rx_, ry_, rz_, col, kind) { put(k, P, unitSph(), col, kind, x, y, z, 0, 0, 0, rx_, ry_, rz_); }
  function xf(x, y, z, ry, parent) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry || 0, 0)), new THREE.Vector3(1, 1, 1));
    if (parent) m.premultiply(parent);
    return m;
  }

  // ---- the cut silhouettes (x across, y down from the arm centreline) -------
  const CUT = {
    shirt: [[-0.07, -0.075], [-0.2, -0.12], [-0.212, -0.28], [-0.222, -0.8], [0.222, -0.8], [0.212, -0.28], [0.2, -0.12], [0.07, -0.075], [0, -0.115]],
    blouse: [[-0.065, -0.08], [-0.19, -0.12], [-0.2, -0.28], [-0.205, -0.7], [0.205, -0.7], [0.2, -0.28], [0.19, -0.12], [0.065, -0.08], [0, -0.2]],
    slvLong: [[-0.2, -0.12], [-0.245, -0.15], [-0.262, -0.62], [-0.212, -0.63], [-0.205, -0.3]],
    slvShort: [[-0.2, -0.12], [-0.262, -0.17], [-0.248, -0.31], [-0.205, -0.29]],
    collar: [[-0.07, -0.075], [-0.004, -0.115], [-0.03, -0.17], [-0.092, -0.118]],
    jkSlv: [[-0.225, -0.115], [-0.272, -0.15], [-0.288, -0.66], [-0.232, -0.672], [-0.228, -0.32]],
    lapel: [[-0.075, -0.07], [0, -0.44], [-0.034, -0.44], [-0.135, -0.18], [-0.112, -0.122]],
    shirtV: [[-0.068, -0.078], [0.068, -0.078], [0, -0.44]],
    trouser: [[-0.19, -0.085], [0.19, -0.085], [0.205, -0.33], [0.17, -1.1], [0.03, -1.1], [0, -0.42], [-0.03, -1.1], [-0.17, -1.1], [-0.205, -0.33]],
    dress: [[-0.12, -0.16], [-0.06, -0.215], [0.06, -0.215], [0.12, -0.16], [0.13, -0.37], [0.3, -1.05], [-0.3, -1.05], [-0.13, -0.37]],
    tieF: [[-0.03, -0.07], [0.03, -0.07], [0.045, -0.53], [0, -0.58], [-0.045, -0.53]],
    tieB: [[-0.02, -0.07], [0.02, -0.07], [0.028, -0.45], [0, -0.48], [-0.028, -0.45]],
    bow: [[0, -0.105], [-0.05, -0.08], [-0.1, -0.09], [-0.105, -0.155], [-0.05, -0.165], [0, -0.135], [0.05, -0.165], [0.105, -0.155], [0.1, -0.09], [0.05, -0.08]],
  };
  function jacketCut(len) {
    return [[-0.075, -0.07], [-0.225, -0.115], [-0.235, -0.3], [-0.24, -len], [0.24, -len], [0.235, -0.3], [0.225, -0.115], [0.075, -0.07], [0, -0.12]];
  }
  function cut(key, pts, depth, bevel) { return prismGeo(key, pts, depth, bevel); }
  function cutPair(k, P, key, pts, depth, bevel, col, kind, z) {
    put(k, P, cut(key + "L", pts, depth, bevel), col, kind, 0, 0, z || 0);
    put(k, P, cut(key + "R", mirrorPts(pts), depth, bevel), col, kind, 0, 0, z || 0);
  }

  // ---- hangers -----------------------------------------------------------
  const WOOD_H = 0x6b4a2e, CHROME = 0xc9ced4, BLACK_H = 0x1d1f23;
  function hookOn(k, P) {
    put(k, P, GEO.hook || (GEO.hook = new THREE.TorusGeometry(0.02, 0.0025, 4, 10, Math.PI * 1.3)),
        CHROME, "metal", 0, 0, 0, 0, 0, -0.15 * Math.PI);
    bx(k, P, 0, -0.045, 0, 0.005, 0.05, 0.005, CHROME, "metal");
  }
  function hangerWood(k, P, half) {
    hookOn(k, P);
    const hw = half || 0.21;
    for (const s of [-1, 1]) bx(k, P, s * hw / 2, -0.084, 0, hw + 0.01, 0.016, 0.03, WOOD_H, "gloss", 0, 0, -s * 0.3);
  }
  function hangerClamp(k, P) {
    hookOn(k, P);
    bx(k, P, 0, -0.07, 0, 0.36, 0.014, 0.022, BLACK_H, "gloss");
    for (const s of [-1, 1]) bx(k, P, s * 0.15, -0.087, 0, 0.032, 0.035, 0.03, CHROME, "metal");
  }
  function swingTag(k, P, x, y, z) {
    bx(k, P, x, y + 0.03, z, 0.002, 0.06, 0.002, 0xcbb68a);
    bx(k, P, x, y - 0.005, z, 0.036, 0.055, 0.003, 0xf3f0e6);
  }

  // ---- one garment on its hanger. P's origin = the arm centreline, +Z = front
  function garment(k, P, L) {
    const c = L.c, dk = tone(c, -0.22), lt = tone(c, 0.14);
    const t = L.type;
    if (t === "trousers") {
      hangerClamp(k, P);
      put(k, P, cut("trouser", CUT.trouser, 0.03, 0.007), c, "solid");
      bx(k, P, 0, -0.105, 0.023, 0.39, 0.04, 0.004, dk);                       // waistband
      for (const s of [-1, 1]) bx(k, P, s * 0.1, -0.7, 0.023, 0.004, 0.72, 0.003, lt);   // pressed creases
      bx(k, P, 0.025, -0.22, 0.023, 0.004, 0.18, 0.003, dk);                   // fly seam
      swingTag(k, P, 0.17, -0.2, 0.026);
      return;
    }
    if (t === "tie" || t === "bowtie") {
      hookOn(k, P);
      bx(k, P, 0, -0.07, 0, 0.14, 0.012, 0.012, CHROME, "metal");              // tie bar
      if (t === "tie") {
        put(k, P, cut("tieF", CUT.tieF, 0.008, 0.003), c, "solid", 0, 0, 0.012);
        put(k, P, cut("tieB", CUT.tieB, 0.006, 0.002), dk, "solid", 0.012, 0, -0.006);
      } else {
        bx(k, P, 0, -0.13, 0, 0.16, 0.1, 0.004, 0xf3f0e6);                    // display card
        put(k, P, cut("bow", CUT.bow, 0.03, 0.004), c, "solid", 0, 0, 0.02);
        bx(k, P, 0, -0.123, 0.036, 0.03, 0.04, 0.02, lt);
      }
      return;
    }
    if (t === "dress") {
      hangerWood(k, P, 0.18);
      put(k, P, cut("dress", CUT.dress, 0.035, 0.007), c, "solid");
      for (const s of [-1, 1]) bx(k, P, s * 0.09, -0.13, 0.004, 0.018, 0.1, 0.01, c);   // straps
      bx(k, P, 0, -0.38, 0.025, 0.27, 0.035, 0.004, L.c2 != null ? L.c2 : dk);           // waist sash
      if (L.c2 != null) bx(k, P, 0, -1.02, 0.025, 0.58, 0.03, 0.004, L.c2);             // hem trim
      swingTag(k, P, 0.14, -0.4, 0.028);
      return;
    }
    const isShirt = (t === "collar" || t === "tee" || t === "blouse");
    if (isShirt) {
      hangerWood(k, P, 0.2);
      const body = t === "blouse" ? cut("blouse", CUT.blouse, 0.03, 0.007) : cut("shirt", CUT.shirt, 0.03, 0.007);
      put(k, P, body, c, "solid");
      const slv = t === "tee" ? CUT.slvShort : CUT.slvLong;
      cutPair(k, P, t === "tee" ? "slvS" : "slvL", slv, 0.026, 0.006, c, "solid", 0.004);
      const zf = 0.023;
      if (t === "collar") {
        cutPair(k, P, "collar", CUT.collar, 0.01, 0.003, lt, "solid", zf + 0.004);
        bx(k, P, 0, -0.45, zf, 0.026, 0.68, 0.004, lt);                        // placket
        for (let i = 0; i < 5; i++) bx(k, P, 0, -0.17 - i * 0.13, zf + 0.003, 0.011, 0.011, 0.004, 0xeeeeea);
        for (const s of [-1, 1]) bx(k, P, s * 0.237, -0.6, 0.02, 0.05, 0.06, 0.004, lt);   // cuffs
      } else if (t === "tee") {
        put(k, P, GEO.neckRib || (GEO.neckRib = new THREE.TorusGeometry(0.068, 0.007, 4, 12, Math.PI)),
            dk, "solid", 0, -0.078, zf - 0.004, 0, 0, Math.PI);
        if (L.c2 != null) bx(k, P, 0, -0.33, zf, 0.2, 0.16, 0.004, L.c2);       // chest print
      } else {
        bx(k, P, 0, -0.14, zf, 0.012, 0.12, 0.004, dk);                       // blouse keyhole
      }
      swingTag(k, P, -0.245, -0.55, 0.02);
      return;
    }
    // ---- tailoring + outerwear -----------------------------------------------
    const len = { blazer: 0.82, suit: 0.82, pilot: 0.72, bomber: 0.64, puffer: 0.68, hoodie: 0.7, denim: 0.62,
                  varsity: 0.64, track: 0.66, chef: 0.78, coveralls: 0.7, jacket: 0.74 }[t] || 0.74;
    const deep = (t === "puffer") ? 0.1 : (t === "hoodie" || t === "bomber" || t === "varsity") ? 0.06 : 0.045;
    hangerWood(k, P, 0.23);
    // a suit hangs its trousers folded over the hanger's lower bar, below the jacket
    if (t === "suit" || t === "track" || t === "coveralls" || t === "pilot") {
      const lc = L.legs != null ? L.legs : 0x2a2d34;
      bx(k, P, 0, -0.34, -0.03, 0.3, 0.012, 0.012, WOOD_H, "gloss");          // trouser bar
      bx(k, P, 0, -len - 0.12, -0.03, 0.34, len * 0.2 + 0.44, 0.022, lc);      // folded legs below the hem
      bx(k, P, 0, -len - 0.34, -0.018, 0.004, 0.36, 0.003, tone(lc, 0.14));    // fold crease
    }
    const sleeveCol = t === "varsity" ? (L.c2 != null ? L.c2 : 0xeae6dc) : c;
    const bodyCol = t === "pilot" ? 0xeef0f2 : c;
    put(k, P, cut("jk" + len + "_" + deep, jacketCut(len), deep, 0.008), bodyCol, "solid");
    cutPair(k, P, "jkSlv" + deep, CUT.jkSlv, deep * 0.8, 0.007, t === "pilot" ? 0xeef0f2 : sleeveCol, "solid", 0.003);
    const zf = deep / 2 + 0.009;
    if (t === "blazer" || t === "suit" || t === "chef") {
      if (t !== "chef") {
        put(k, P, cut("shirtV", CUT.shirtV, 0.006, 0), L.shirt, "solid", 0, 0, zf);
        cutPair(k, P, "lapel", CUT.lapel, 0.008, 0.002, L.lapel ?? (L.bow ? tone(c, 0.1) : lt), L.bow ? "gloss" : "solid", zf + 0.004);
        if (L.bow) put(k, P, cut("bowS", CUT.bow.map(function (p) { return [p[0] * 0.55, p[1] * 0.55 - 0.05]; }), 0.02, 0.003), 0x0b0c10, "solid", 0, 0, zf + 0.008);
        else if (L.neck != null) put(k, P, cut("tieS", CUT.tieF.map(function (p) { return [p[0] * 0.7, p[1] * 0.7 - 0.03]; }), 0.006, 0.002), L.neck, "solid", 0, 0, zf + 0.003);
        if (L.vest != null) bx(k, P, 0, -0.39, zf + 0.004, 0.105, 0.125, 0.006, L.vest);
        if (L.square) bx(k, P, 0.13, -0.288, zf + 0.002, 0.065, 0.02, 0.004, L.shirt);
        for (const x of L.db ? [-0.054, 0.054] : [0.012])
          for (let i = 0; i < 2; i++) bx(k, P, x, -0.5 - i * 0.1, zf + 0.004, 0.016, 0.016, 0.006, tone(c, -0.45));
        for (const s of [-1, 1]) bx(k, P, s * 0.12, -0.62, zf + 0.001, 0.12, 0.02, 0.006, dk);   // pocket flaps
        bx(k, P, 0.13, -0.3, zf + 0.001, 0.08, 0.012, 0.005, dk);                             // breast welt
      } else {
        bx(k, P, 0, -0.085, zf, 0.16, 0.04, 0.006, L.c2 != null ? L.c2 : dk);                // collar band
        for (const s of [-1, 1]) for (let i = 0; i < 4; i++) bx(k, P, s * 0.07, -0.2 - i * 0.12, zf + 0.002, 0.018, 0.018, 0.006, 0xd8d6cc);
      }
    } else if (t === "pilot") {
      put(k, P, cut("tieS", CUT.tieF.map(function (p) { return [p[0] * 0.7, p[1] * 0.7 - 0.03]; }), 0.006, 0.002), L.neck || 0x1a1c24, "solid", 0, 0, zf + 0.003);
      for (const s of [-1, 1]) bx(k, P, s * 0.16, -0.1, zf - 0.01, 0.1, 0.02, 0.05, 0x1a1c24, "solid", 0, 0, -s * 0.3);   // epaulettes
      for (const s of [-1, 1]) bx(k, P, s * 0.12, -0.28, zf, 0.1, 0.1, 0.004, tone(0xeef0f2, -0.08));                 // chest pockets
    } else {
      // zip / button line down the front
      bx(k, P, 0, -len / 2 - 0.05, zf, t === "denim" ? 0.01 : 0.008, len - 0.12, 0.004, t === "denim" ? 0xb08a4a : tone(c, -0.45));
      if (t === "bomber" || t === "varsity" || t === "track") {
        bx(k, P, 0, -len + 0.03, zf - 0.002, 0.49, 0.06, 0.006, t === "varsity" ? 0x1c1d22 : dk);   // ribbed hem
        bx(k, P, 0, -0.09, zf - 0.004, 0.17, 0.05, 0.008, t === "varsity" ? 0x1c1d22 : dk);       // rib collar
        for (const s of [-1, 1]) bx(k, P, s * 0.26, -0.64, zf - 0.006, 0.058, 0.05, 0.006, dk);   // rib cuffs
      }
      if (t === "track") for (const s of [-1, 1]) bx(k, P, s * 0.278, -0.4, zf - 0.004, 0.012, 0.5, 0.004, 0xf2f2f0, "solid", 0, 0, s * 0.03);
      if (t === "puffer") for (let i = 1; i < 6; i++) bx(k, P, 0, -0.07 - i * 0.11, zf, 0.47, 0.012, 0.006, dk);
      if (t === "hoodie") {
        sph(k, P, 0, -0.11, -deep / 2 - 0.03, 0.15, 0.1, 0.05, dk);                 // hood lying down the back
        bx(k, P, 0, -0.5, zf, 0.28, 0.14, 0.006, dk);                               // kangaroo pocket
        for (const s of [-1, 1]) bx(k, P, s * 0.03, -0.18, zf + 0.004, 0.006, 0.16, 0.004, 0xeeeeea);   // drawcords
        bx(k, P, 0, -len + 0.03, zf - 0.002, 0.49, 0.05, 0.006, dk);
      }
      if (t === "denim") {
        for (const s of [-1, 1]) {
          bx(k, P, s * 0.11, -0.24, zf, 0.1, 0.03, 0.006, dk);                      // chest flap
          bx(k, P, s * 0.11, -0.3, zf - 0.002, 0.004, 0.14, 0.004, 0xb08a4a);        // contrast seam
        }
        bx(k, P, 0, -len + 0.04, zf, 0.49, 0.05, 0.006, dk);                        // waistband
      }
    }
    swingTag(k, P, -0.27, -0.6, zf - 0.005);
  }

  // ============================================================
  //  A DISPLAY FORM THAT WEARS THE LOOK. Fibreglass form: egg head, neck,
  //  shaped torso, jointed arms, legs on a floor plate with a calf rod. The
  //  garment IS the form's surface: torso and sleeves in the jacket's cloth,
  //  a jacket skirt over the hips, lapels over a shirt V, trousers on the
  //  legs. P's origin = floor under the form, +Z = the way it faces.
  // ============================================================
  function mannequin(k, P, L, dark, seed) {
    const skin = dark ? 0x34373e : 0xe4ddd0, skinK = "gloss";
    const jacket = L && (L.type === "blazer" || L.type === "suit" || L.type === "bomber" || L.type === "jacket" ||
                         L.type === "denim" || L.type === "varsity" || L.type === "puffer" || L.type === "hoodie" ||
                         L.type === "track" || L.type === "chef" || L.type === "coveralls" || L.type === "pilot");
    const dress = L && L.type === "dress";
    const top = L ? (L.type === "pilot" ? 0xeef0f2 : L.c) : skin, topK = L ? "solid" : skinK;
    const sleeve = L ? (L.type === "varsity" ? (L.c2 != null ? L.c2 : 0xeae6dc) : top) : skin;
    const legs = L && !dress ? (L.legs != null ? L.legs : 0x2a2d34) : skin, legK = (L && !dress) ? "solid" : skinK;
    // base: a round steel plate and a calf rod
    cy(k, P, 0, 0.008, -0.02, 0.2, 0.016, 0x2a2c30, "metal", 0, 0, 0, null, 24);
    cy(k, P, 0.09, 0.2, -0.04, 0.008, 0.36, CHROME, "metal");
    const lean = (seed - 0.5) * 0.06;
    for (const s of [-1, 1]) {
      const x = s * 0.09;
      bx(k, P, x, 0.045, 0.03, 0.085, 0.06, 0.24, dress ? 0x1c1d22 : 0x2a211c, "gloss");        // shoe
      cy(k, P, x, 0.3, 0, 0.042, 0.46, legs, legK, s * lean, 0, 0, 0.056);                        // shin
      cy(k, P, x, 0.75, 0, 0.058, 0.46, legs, legK, 0, 0, 0, 0.082);                              // thigh
    }
    sph(k, P, 0, 0.99, 0, 0.17, 0.11, 0.11, jacket ? top : legs, jacket ? topK : legK);          // hips
    cy(k, P, 0, 1.08, 0, 0.14, 0.18, top, topK, 0, 0, 0, 0.13, 16, 0.66);                        // waist
    cy(k, P, 0, 1.3, 0, 0.14, 0.28, top, topK, 0, 0, 0, 0.19, 16, 0.62);                         // chest
    sph(k, P, 0, 1.42, 0, 0.19, 0.06, 0.115, top, topK);                                         // shoulder line
    if (jacket) cy(k, P, 0, 0.98, 0, 0.19, 0.24, top, topK, 0, 0, 0, 0.16, 16, 0.72);           // jacket skirt over the hips
    if (dress) cy(k, P, 0, 0.72, 0, 0.3, 0.62, top, topK, 0, 0, 0, 0.15, 18, 0.8);              // skirt
    // arms: one hangs, the other bends at the elbow (the stance comes off the seed)
    const bent = seed < 0.5 ? -1 : 1;
    for (const s of [-1, 1]) {
      const sx = s * 0.215;
      sph(k, P, sx, 1.405, 0, 0.058, 0.058, 0.058, sleeve, topK);
      cy(k, P, sx + s * 0.025, 1.24, 0, 0.042, 0.3, sleeve, topK, 0, 0, s * 0.12, 0.05);         // upper arm
      if (s === bent) {
        cy(k, P, sx + s * 0.05, 1.06, 0.1, 0.034, 0.26, sleeve, topK, -1.2, 0, 0, 0.04);          // forearm forward
        sph(k, P, sx + s * 0.05, 1.02, 0.23, 0.035, 0.05, 0.03, skin, skinK);
      } else {
        cy(k, P, sx + s * 0.06, 0.96, 0.01, 0.034, 0.27, sleeve, topK, 0, 0, s * 0.06, 0.04);
        sph(k, P, sx + s * 0.07, 0.8, 0.01, 0.035, 0.055, 0.028, skin, skinK);
      }
    }
    // front details
    const zc = 0.19 * 0.62 + 0.002;
    if (L && (L.type === "blazer" || L.type === "suit")) {
      put(k, P, cut("mV", [[-0.065, 0], [0.065, 0], [0, -0.22]], 0.006, 0), L.shirt, "solid", 0, 1.44, zc - 0.006, 0.12);
      for (const s of [-1, 1]) bx(k, P, s * 0.05, 1.33, zc - 0.002, 0.035, 0.24, 0.006, tone(L.c, L.bow ? 0.1 : 0.14), L.bow ? "gloss" : "solid", 0.12, 0, s * 0.32);
      if (L.bow) bx(k, P, 0, 1.425, zc + 0.004, 0.08, 0.03, 0.02, 0x0b0c10);
      else if (L.neck != null) bx(k, P, 0, 1.32, zc - 0.002, 0.035, 0.2, 0.008, L.neck, "solid", 0.12);
      bx(k, P, 0, 1.12, 0.14 * 0.66 + 0.004, 0.018, 0.018, 0.006, tone(L.c, -0.45));
    } else if (L && L.type !== "dress") {
      bx(k, P, 0, 1.2, zc - 0.008, 0.008, 0.46, 0.004, tone(L.c, -0.4));                         // zip / button line
    }
    cy(k, P, 0, 1.51, 0, 0.042, 0.12, skin, skinK);                                              // neck
    sph(k, P, 0, 1.65, 0.005, 0.088, 0.115, 0.1, skin, skinK);                                  // head
  }

  /* ---- THE FORM WEARS THE REAL GARMENT ------------------------------------
     The mannequin above is a stack of cylinders painted the garment's colour:
     it shows a colour, not the thing you will be wearing. A dressed form is
     now the game's own body (CBZ.human.build, the rig every person in the
     city is) put through the one wear path the mirror uses on YOU
     (cityDisplayGarment with this visualId), so the jacket on the form is
     the jacket's own atlas, lapels, shell and cuffs, on a real torso. It is
     finished as a display form: gloss white (or a tailor's dark) "skin", no
     face, no hair, standing on the steel plate and calf rod. Built once with
     the floor (lazily, at the door) and never animated; the rig's geometry is
     the shared cache every body uses, so undress() lifts it out before it
     disposes the fixture buffers. Returns false (and the caller draws the old
     mannequin) wherever the rig or the wardrobe is not loaded. */
  // Static mannequin sleeves and trouser legs share the same atlas. Bake
  // the display pose once per group of compatible meshes on phones. The
  // player's shared rig geometry and its texture stay untouched.
  function batchCloth(S, root, cloth) {
    const merge = THREE.BufferGeometryUtils?.mergeGeometries || THREE.BufferGeometryUtils?.mergeBufferGeometries;
    if (!cloth || !merge) return;
    const buckets = new Map();
    root.traverseVisible(m => {
      if (!m.isMesh || m.material !== cloth || m.children.length || m.isSkinnedMesh ||
          !m.geometry.index || m.matrixWorld.determinant() <= 0) return;
      const key = Object.keys(m.geometry.attributes).sort().join();
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(m);
    });
    const inv = root.matrixWorld.clone().invert();
    for (const parts of buckets.values()) {
      if (parts.length < 3) continue;
      const baked = parts.map(m => m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)));
      const combined = merge(baked, false);
      if (!combined) continue;
      const model = new THREE.Mesh(combined, cloth);
      model.castShadow = parts[0].castShadow;
      model.receiveShadow = parts[0].receiveShadow;
      root.add(model);
      for (const m of parts) m.parent.remove(m);
      (S.baked || (S.baked = [])).push(combined);
    }
  }
  const FORM_FEM = { dress: 1, sundress: 1, blouse: 1 };
  function dressedForm(S, parent, F, P, visualId, dark, seed) {
    if (!CBZ.human || !CBZ.human.build || !CBZ.cityApplyComposite || !CBZ.cityComposableSpec) return false;
    const sp = CBZ.cityComposableSpec(visualId);
    if (!sp) return false;
    let rig = null;
    try {
      const finish = dark ? 0x34373e : 0xe4ddd0;
      const fem = !!(sp.painted && FORM_FEM[sp.painted]);
      rig = CBZ.human.build({ build: fem ? "f" : "m", physique: "slim", skin: finish, hair: finish, eye: finish,
        legs: 0x2a2d34, torso: 0xf1f2ec, collar: 0xf1f2ec, arms: 0xf1f2ec, shoes: 0x1c1d22 });
      // a shirt / tie / trousers piece is shown over the house basics: a white
      // shirt and charcoal trousers, the same base the mirror dresses you on
      const rec = CBZ.cityDisplayGarment?.(visualId);
      if (rec && CBZ.cityRecolorRig) CBZ.cityRecolorRig(rig, rec.colors, rec);
      else CBZ.cityApplyComposite(rig, { shirt: 0xf1f2ec, legs: 0x2a2d34, items: [visualId] });
    } catch (e) { return false; }
    const ch = rig, grp = ch.group;
    // a form has no face and no hair: the features and the hair go, the head
    // stays (the skull in the form's finish is the mannequin's head)
    if (ch.neck) ch.neck.children.forEach(function (o) { if (o !== ch.head && o.name !== "head") o.visible = false; });
    ((ch.skinSlots && ch.skinSlots.hair) || []).forEach(function (m) { if (m) m.visible = false; });
    // the display stance: arms eased off the body, one forearm forward
    const P0 = ch.parts || {}, bent = seed < 0.5 ? P0.la : P0.ra;
    if (P0.la) P0.la.rotation.z = 0.10;
    if (P0.ra) P0.ra.rotation.z = -0.10;
    if (bent && bent.userData && bent.userData.low) bent.userData.low.rotation.x = -0.9;
    grp.userData.formRig = true; grp.userData.visualId = visualId;
    // world placement: the kit frame x the fixture frame, the plate under the feet
    const M = new THREE.Matrix4().multiplyMatrices(F, P);
    M.decompose(grp.position, grp.quaternion, _s);
    grp.position.y += 0.016;
    grp.updateMatrixWorld(true);
    if (PHONE && S.lot) batchCloth(S, grp, ch._clothesMat);
    parent.add(grp);
    (S.formRigs || (S.formRigs = [])).push(grp);
    return true;
  }
  // the turntable's door: one dressed form, alone (tools / the lab asset kit)
  CBZ.clothingStoreForm = function (visualId, dark, seed) {
    const S = {}, g0 = new THREE.Group(), I = new THREE.Matrix4();
    return dressedForm(S, g0, I, I, visualId, !!dark, seed == null ? 0.3 : seed) ? g0 : null;
  };
  function formPlate(k, P) {
    cy(k, P, 0, 0.008, -0.02, 0.2, 0.016, 0x2a2c30, "metal", 0, 0, 0, null, 24);
    cy(k, P, 0.06, 0.2, -0.06, 0.008, 0.36, CHROME, "metal");
  }

  // ============================================================
  //  FIXTURES
  // ============================================================
  // the finishes: a bright outfitter's white slatwall and oak, a tailor's
  // dark-stained panelling (FIN is set per store as its displays are built)
  const FIN_SHOP = { mdf: 0xe9e5dc, slat: 0xd9d4ca, groove: 0xb9b3a8, oak: 0x8a6a4a, clad: 0x4a3a2c, trim: 0xb9a27a };
  const FIN_TAILOR = { mdf: 0x3b2a1f, slat: 0x4a3326, groove: 0x2a1b12, oak: 0x5e3b22, clad: 0x2a1b12, trim: 0xb08a4a };
  let FIN = FIN_SHOP;
  // a slatwall panel on a wall face (local frame: centred at x=0, the panel's
  // face toward +Z), with its horizontal grooves
  function slatwall(k, P, len, y0, y1) {
    const h = y1 - y0;
    bx(k, P, 0, y0 + h / 2, -0.01, len, h, 0.02, FIN.slat);
    for (let y = y0 + 0.15; y < y1 - 0.05; y += 0.15) bx(k, P, 0, y, 0.0015, len, 0.012, 0.004, FIN.groove);
    bx(k, P, 0, y1 + 0.02, -0.005, len + 0.04, 0.04, 0.03, FIN.mdf);             // cap
    bx(k, P, 0, y0 / 2, -0.005, len + 0.04, y0, 0.03, 0x3a3630);                // kick down to the floor
  }
  // a face-out waterfall arm leaving the panel at local z=0 toward +Z
  function arm(k, P, y, reach) {
    bx(k, P, 0, y - 0.01, 0.015, 0.02, 0.06, 0.02, CHROME, "metal");            // bracket in the slat
    cy(k, P, 0, y, reach / 2 + 0.02, 0.008, reach, CHROME, "metal", Math.PI / 2);
    sph(k, P, 0, y, reach + 0.02, 0.013, 0.013, 0.013, CHROME, "metal");        // ball end
  }
  // the nesting table of folded stacks. Every pile is a REAL garment of the
  // store's (its slot is pushed by the caller at the pile: owner, 2026-12-03,
  // no fake goods); the spare stacks on the lower shelf that stood for
  // nothing are gone.
  function foldTable(k, P, w, d, cols) {
    const top = 0.78;
    bx(k, P, 0, top - 0.02, 0, w, 0.04, d, FIN.oak, "gloss");
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(k, P, sx * (w / 2 - 0.05), (top - 0.04) / 2, sz * (d / 2 - 0.05), 0.05, top - 0.04, 0.05, 0x2a2622);
    bx(k, P, 0, 0.22, 0, w - 0.1, 0.03, d - 0.1, FIN.oak, "gloss");              // lower shelf
    const n = Math.max(2, Math.floor(w / 0.36));
    const rr = CBZ.storeFixtureKit.rng(Math.round(w * 100 + d * 7));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (i + 0.5) * (w / n), col = cols[i % cols.length];
      const pile = 4 + Math.floor(rr() * 4);
      for (let j = 0; j < pile; j++) {
        const jx = (rr() - 0.5) * 0.02, jz = (rr() - 0.5) * 0.02, yy = top + 0.017 + j * 0.034;
        bx(k, P, x + jx, yy, jz, 0.28, 0.03, 0.22, col, "solid", 0, (rr() - 0.5) * 0.04, 0);
        bx(k, P, x + jx, yy + 0.004, jz + 0.111, 0.28, 0.012, 0.004, tone(col, -0.2));   // the fold line
      }
    }
    return n;
  }

  // ============================================================
  //  ONE STORE = ONE INSTANCE. Gang City's outfitter is one of them (found on
  //  the city's lots); every island outfitter and tailor is another, mounted
  //  by world/island_shops.js through CBZ.clothingStoreMount and taken down
  //  with its island. Same racks, same forms, same mirror, same counter.
  // ============================================================
  const STORES = [];
  function newStore(o) {
    return Object.assign({ lot: null, cs: null, group: null, winGroup: null, root: null, slots: [], built: false,
      dressed: false, near: false, cx: 0, cz: 0, cols: [], tux: null, tailor: false, mult: 1,
      island: false, arena: null, clerk: null, till: null, ledger: null, clerkOpts: null }, o || {});
  }

  // ---- build the displays (lazily, when you come down the street) ----------
  // (in steps, city/shopfloor.js stand: a garment, a form, a finish at a time. FIN is said again after each pause: another
  // shop may have been furnished meanwhile)
  function* buildDisplays(S) {
    const cs = S.cs, KIT = CBZ.storeFixtureKit, fin = S.tailor ? FIN_TAILOR : FIN_SHOP;
    if (!KIT) return;
    FIN = fin;
    const group = new THREE.Group();
    group.name = "clothing-store"; group.visible = false;
    S.group = group;
    const root = S.root || (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
    root.add(group);
    S.cx = cs.cx; S.cz = cs.cz;
    const b = S.lot.building;
    const tx = cs.tx, tz = cs.tz, inx = cs.inx, inz = cs.inz;
    const halfTan = cs.halfTan, halfIn = cs.halfIn, wt = cs.wt;
    const FF = cs.ff, CEIL = cs.ceil;
    const walk = cs.walk || 0;                  // depth the walk along the front wall keeps (islands)
    const yaw = KIT.yawOf(tx, tz);
    // kit-local: x = lateral (tangent), z = halfIn - depth (so +Z faces the door)
    const kit = KIT.create().frame(cs.cx, 0, cs.cz, yaw);
    const L2 = function (lat, depth) { return { x: lat, z: halfIn - depth }; };
    const faceYaw = function (dLat, dDepth) { return Math.atan2(dLat, -dDepth); };
    const at = function (lat, depth) {
      return { x: cs.cx + tx * lat + inx * (depth - halfIn), z: cs.cz + tz * lat + inz * (depth - halfIn) };
    };
    const col = function (lat0, lat1, d0, d1, y1) {
      const a = at(lat0, d0), c2 = at(lat1, d1);
      const r = { minX: Math.min(a.x, c2.x), maxX: Math.max(a.x, c2.x), minZ: Math.min(a.z, c2.z), maxZ: Math.max(a.z, c2.z), y0: FF - 0.2, y1: FF + y1 };
      S.cols.push(r);
    };

    const { wall, forms, tux } = partitionStock(S.tailor, h01(cs.cx, cs.cz, "selection"), S.lot);
    const darkForms = S.tailor || h01(cs.cx, cs.cz, "formtone") > 0.5;
    const looks = {};
    const lookFor = function (vid) { return looks[vid] || (looks[vid] = lookOf(vid)); };
    const itemSlot = function (it, x, y, z, extra) {
      const sp = CBZ.cityComposableSpec(it.visualId);
      return Object.assign({ kind: "item", store: S, name: it.name, visualId: it.visualId, label: it.label,
        drip: (sp && sp.drip) || it.drip || 0, x: x, y: y, ay: y, ar: 0.18, z: z, reach: RACK_REACH, dot: RACK_DOT }, extra || null);
    };

    // ---- THE RUNS -----------------------------------------------------------
    // Both side walls get slatwall + a face-out arm per garment; a deep room
    // also gets a double-sided spine down the middle. The runs stop short of
    // the back wall so the fitting corner and the cash wrap have their room.
    // A tailor hangs fewer pieces further apart.
    const railLen = Math.max(2.4, 2 * halfIn - 3.2);
    const wallFace = halfTan - wt;
    const REACH = 0.34;
    const d00 = Math.max(0.9, walk + 0.45);
    const runs = [];
    [-1, 1].forEach(function (sgn) {
      runs.push({ lat: sgn * (wallFace - REACH + 0.05), face: -sgn, panel: sgn * wallFace, d0: d00, d1: d00 + Math.max(0.2, railLen - 0.6 - (d00 - 0.9)) });
    });
    const gd0 = Math.max(3.4, walk + 1.2), gd1 = 2 * halfIn - 4.3;
    const spine = !S.tailor && (gd1 - gd0) >= 2.4 && halfTan >= 3.4;
    if (spine) [-1, 1].forEach(function (sgn) {
      runs.push({ lat: sgn * (0.07 + REACH - 0.05), face: sgn, panel: sgn * 0.07, d0: gd0, d1: gd1, spine: true });
    });
    // panels + spine carcass
    runs.forEach(function (run) {
      // the panel runs 0.45 m past the first arm and 0.25 m past the last
      const mid = (run.d0 + run.d1) / 2 - 0.1, len = (run.d1 - run.d0) + 0.7;
      const p = L2(run.panel, mid);
      slatwall(kit, xf(p.x, FF, p.z, faceYaw(run.face, 0)), len, 0.3, 2.25);
    });
    if (spine) {
      const mid = (gd0 + gd1) / 2, len = (gd1 - gd0) + 0.9, p = L2(0, mid);
      const P = xf(p.x, FF, p.z, 0);                                               // local z runs down the room
      bx(kit, P, 0, 1.16, 0, 0.1, 2.2, len, FIN.mdf);                              // carcass between the faces
      bx(kit, P, 0, 0.03, 0, 0.34, 0.06, len + 0.1, 0x2a2622);                     // plinth
      col(-0.2, 0.2, gd0 - 0.45, gd1 + 0.45, 2.3);
    }
    S._runs = runs.length; S._gondola = spine;

    // hand each garment a run and a place in it, sized by run LENGTH
    const lens = runs.map(function (r) { return Math.max(0.5, r.d1 - r.d0); });
    let totalLen = 0; lens.forEach(function (l) { totalLen += l; });
    const runCount = []; let assigned = 0;
    for (let r = 0; r < runs.length; r++) {
      const q = (r === runs.length - 1) ? (wall.length - assigned)
        : Math.min(wall.length - assigned, Math.round(wall.length * lens[r] / totalLen));
      runCount[r] = Math.max(0, q); assigned += runCount[r];
    }
    const runOf = [], posOf = [];
    let curRun = 0, inRun = 0;
    for (let i = 0; i < wall.length; i++) {
      while (curRun < runs.length - 1 && inRun >= (runCount[curRun] || 0)) { curRun++; inRun = 0; }
      runOf[i] = curRun; posOf[i] = inRun++;
    }
    yield; FIN = fin;
    for (let i = 0; i < wall.length; i++) {
      const it = wall[i];
      const run = runs[runOf[i]], n = runCount[runOf[i]] || 1;
      const t = n > 1 ? (posOf[i] / (n - 1)) : 0.5;
      const depth = run.d0 + t * (run.d1 - run.d0);
      const L = lookFor(it.visualId);
      const y = FF + ARM_Y;
      const pp = L2(run.panel, depth);
      arm(kit, xf(pp.x, FF, pp.z, faceYaw(run.face, 0)), ARM_Y, REACH);
      const gp = L2(run.lat, depth);
      garment(kit, xf(gp.x, y, gp.z, faceYaw(run.face, 0)), L);
      const w = at(run.lat, depth);
      S.slots.push(itemSlot(it, w.x, y, w.z));
      yield; FIN = fin;
    }

    // ---- THE ENTRANCE HEROES ----------------------------------------------
    // Clustered to one side of the door (the lot's own coin) so no form ever
    // stands in the lane you walk in by.
    const heroSide = cs.heroSide || (h01(cs.cx, cs.cz, "heroes") < 0.5 ? -1 : 1);
    for (let i = 0; i < forms.length; i++) {
      const it = forms[i];
      // A narrow frontage gets a second row instead of stacked bodies.
      const across = Math.max(1, Math.min(3, 1 + Math.floor((halfTan - 2.45) / 0.82)));
      const lat = heroSide * Math.min(halfTan - 1.05, 1.4 + (i % across) * Math.min(1.1, (halfTan - 2.45) / Math.max(1, across - 1)));
      const depth = Math.max(2.15, walk + 0.5) + Math.floor(i / across) * 1.1 + (i % 2) * 0.22;
      const p = L2(lat, depth), seed = h01(cs.cx + i, cs.cz, "form");
      const FP = xf(p.x, FF, p.z, (seed - 0.5) * 0.6);
      if (dressedForm(S, group, kit.F, FP, it.visualId, darkForms, seed)) formPlate(kit, FP);
      else mannequin(kit, FP, lookFor(it.visualId), darkForms, seed);
      const w = at(lat, depth);
      col(lat - 0.2, lat + 0.2, depth - 0.2, depth + 0.2, 1.8);
      S.slots.push(itemSlot(it, w.x, FF + 1.2, w.z, { mannequin: true }));
      yield; FIN = fin;
    }
    S._forms = forms.length;

    // ---- THE FOLDED TABLE (the other side of the door lane) -----------------
    const tLat = -heroSide * 1.9, tDepth = Math.max(2.7, walk + 0.9), TW = 1.4, TD = 0.8;
    if (!S.tailor && wallFace - REACH - 0.3 - (Math.abs(tLat) + TW / 2) >= 0.8 && 2 * halfIn > 7) {
      const p = L2(tLat, tDepth);
      // the piles: the store's own folding garments (tees, hoodies, denim)
      const folds = wall.filter(function (it) { return /tee|hoodie|jean|pant|shirt|track/i.test(it.name || ""); });
      const pileOf = folds.length ? folds : wall.slice();
      const nP = Math.max(2, Math.floor(TW / 0.36)), cols = [];
      for (let i = 0; i < nP && pileOf.length; i++) cols.push(lookFor(pileOf[i % pileOf.length].visualId).c);
      if (pileOf.length) {
        foldTable(kit, xf(p.x, FF, p.z, 0), TW, TD, cols);
        for (let i = 0; i < nP; i++) {
          const w = at(tLat - TW / 2 + (i + 0.5) * (TW / nP), tDepth);
          S.slots.push(itemSlot(pileOf[i % pileOf.length], w.x, FF + 0.9, w.z));
        }
      }
      col(tLat - TW / 2, tLat + TW / 2, tDepth - TD / 2, tDepth + TD / 2, 0.8);
    }

    // ---- THE CASH WRAP ------------------------------------------------------
    // Where you PAY: the till slot stands on the customer side of it.
    const C = b.counter || KIT.counterOf(S.lot);
    if (C) {
      const CL = Math.max(C.w, C.d), CD = Math.min(C.w, C.d);
      const ck = KIT.create().frame(C.x, 0, C.z, KIT.yawOf(C.tx, C.tz));
      const top = KIT.dressCounter(ck, CL, CD, C.top, FF, { clad: FIN.clad, trim: FIN.trim, work: S.tailor ? 0x1a1410 : 0xe8e4da, kick: 0x1a1612 });
      KIT.till(ck, -CL / 2 + 0.55, top, CD);
      // paper carrier bags standing at the other end, a tissue stack, a hanger bin
      const ex = CL / 2 - 0.3;
      for (let i = 0; i < 3; i++) {
        ck.box(ex - i * 0.02, top + 0.16, -CD / 2 + 0.2 + i * 0.03, 0.3, 0.32, 0.11, S.tailor ? 0x1c1a18 : 0xb58a5a);
        ck.torus(ex - i * 0.02, top + 0.33, -CD / 2 + 0.2 + i * 0.03, 0.06, 0.004, 0x3a2a1c, "solid", 0, 0, 0, Math.PI, 8);
      }
      ck.box(ex - 0.45, top + 0.02, -CD / 2 + 0.22, 0.4, 0.04, 0.3, 0xf6f4ee);
      ck.box(ex - 0.2, FF + 0.22, -CD / 2 - 0.35, 0.4, 0.44, 0.3, 0x2a2c30);        // hanger bin behind the counter
      for (let i = 0; i < 6; i++) ck.box(ex - 0.34 + i * 0.05, FF + 0.47, -CD / 2 - 0.35, 0.01, 0.1, 0.24, BLACK_H, "gloss", 0, 0, 0.3);
      if (S.tailor) {
        // the tailor's things on the worktop: a tape measure, a chalk, a pad of swatches
        ck.torus(ex - 0.95, top + 0.012, 0, 0.05, 0.012, 0xe8d24a, "solid", Math.PI / 2, 0, 0);
        ck.box(ex - 0.7, top + 0.01, 0.08, 0.05, 0.012, 0.03, 0xf2f0ea);
        for (let i = 0; i < 4; i++) ck.box(ex - 1.25 + i * 0.012, top + 0.006 + i * 0.004, -0.05, 0.12, 0.004, 0.08, [0x1c2433, 0x3a3a40, 0x5a4632, 0x22303a][i]);
      }
      yield* ck.buildSteps(group); FIN = fin;
      const tw = { x: C.x - C.inx * (CD / 2 + 0.5), z: C.z - C.inz * (CD / 2 + 0.5) };
      S.till = { kind: "till", store: S, x: tw.x, y: top, ay: top + 0.08, ar: 0.16, z: tw.z, reach: RACK_REACH, dot: 0.4 };
      S.slots.push(S.till);
    }

    // ---- THE FITTING ROOM + MIRROR ------------------------------------------
    // A real cubicle in a back corner: a solid partition wall, a curtain on a
    // ceiling track, a bench, a hook with the piece you carried in. The
    // full-length mirror (the wardrobe) hangs on the side wall just in front
    // of it, where the floor is open (not the clerk's side of the counter).
    const back = 2 * halfIn - wt;                           // back wall inner face (depth)
    const bx0 = num(b.ox, cs.cx), bz0 = num(b.oz, cs.cz);
    const clearAt = function (lat, depth, pad) {
      if (typeof b.clearFloorPoint !== "function") return true;
      const w = at(lat, depth);
      return !!b.clearFloorPoint(w.x - bx0, w.z - bz0, pad);
    };
    const BW = 1.3, BD = 1.4, WH = 2.3;                     // booth width (lateral), depth, wall height
    let sgn = cs.fitSide || (h01(cs.cx, cs.cz, "fitroom") < 0.5 ? -1 : 1);
    const boothFits = function (s2) {
      const mid = s2 * (wallFace - BW / 2);
      return clearAt(mid, back - BD / 2, 0.5) && clearAt(mid, back - BD - 0.6, 0.5);
    };
    let fr = (halfTan - 1.5) >= 2.9;
    if (fr && !boothFits(sgn)) { if (!cs.fitSide && boothFits(-sgn)) sgn = -sgn; else fr = false; }
    if (fr) {
      const inner = sgn * wallFace, part = sgn * (wallFace - BW);
      const front = back - BD;
      // the partition wall between the booth and the shop floor
      const pw = L2(part, back - BD / 2);
      const PW = xf(pw.x, FF, pw.z, 0);
      bx(kit, PW, 0, WH / 2, 0, 0.08, WH, BD, FIN.mdf);
      bx(kit, PW, 0, 0.05, 0, 0.1, 0.1, BD + 0.01, 0x3a3630);
      bx(kit, PW, 0, WH + 0.02, 0, 0.1, 0.04, BD + 0.02, FIN.oak, "gloss");
      col(part - 0.05, part + 0.05, front, back, WH);
      // curtain track hung off the ceiling on two drop rods, curtain mostly drawn
      const tr = L2((inner + part) / 2, front);
      const PT = xf(tr.x, FF, tr.z, 0);
      const ceilH = CEIL - FF;
      const trackY = Math.min(ceilH - 0.02, 2.45);
      bx(kit, PT, 0, trackY, 0, BW, 0.03, 0.03, CHROME, "metal");
      if (ceilH - trackY > 0.05) for (const e of [-0.5, 0.5]) cy(kit, PT, e * (BW - 0.1), (trackY + ceilH) / 2, 0, 0.008, ceilH - trackY, CHROME, "metal");
      const folds = 9, fw = (BW * 0.72) / folds, ch = trackY - 0.2;
      const toWall = inner > part ? 1 : -1;                  // the curtain bunches toward the side wall
      for (let i = 0; i < folds; i++) {
        const x = toWall * (BW / 2 - 0.02 - (i + 0.5) * fw);
        bx(kit, PT, x, trackY - 0.03 - ch / 2, (i % 2) * 0.035, fw * 1.25, ch, 0.012, S.tailor ? 0x2a2230 : 0x5a4a3c, "solid", 0, (i % 2 ? 0.45 : -0.45), 0);
      }
      // inside: a bench against the back wall and a hook on the side wall
      const bn = L2((inner + part) / 2, back - 0.22);
      const PB = xf(bn.x, FF, bn.z, 0);
      bx(kit, PB, 0, 0.44, 0, BW - 0.2, 0.04, 0.36, FIN.oak, "gloss");
      for (const e of [-1, 1]) bx(kit, PB, e * (BW / 2 - 0.2), 0.21, 0, 0.04, 0.42, 0.3, 0x2a2622);
      const seat = at((inner + part) / 2, back - 0.22);
      S.bench = CBZ.propRegisterSeat?.(seat.x, FF, seat.z, yaw, "bench", S.lot, { cushion: 0.46, floorBelow: 0 });
      const hk = L2(inner, back - BD * 0.55);
      const PH = xf(hk.x, FF + 1.75, hk.z, faceYaw(-sgn, 0));
      bx(kit, PH, 0, 0, 0.025, 0.03, 0.03, 0.05, CHROME, "metal");
      if (wall.length) garment(kit, xf(0, 0, 0.06, 0, PH), lookFor(wall[wall.length - 1].visualId));
      // stepping into the booth is trying on too
      const bw = at((inner + part) / 2, back - BD / 2);
      S.slots.push({ kind: "booth", store: S, x: bw.x, y: FF + 1.2, ay: FF + 1.2, ar: 0.2, z: bw.z, reach: 1.6, dot: 0.2 });
    }
    const mlat = sgn * wallFace, mdepth = back - BD - 0.42;
    const mp = L2(mlat, mdepth);
    const PM = xf(mp.x, FF, mp.z, faceYaw(-sgn, 0));
    bx(kit, PM, 0, 1.05, 0.03, 0.78, 1.96, 0.05, S.tailor ? 0x3a2414 : 0x1d1f23, "gloss");   // frame
    bx(kit, PM, 0, 1.05, 0.058, 0.68, 1.84, 0.006, 0xbccbd2, "metal");             // silvered glass
    bx(kit, PM, 0, 0.05, 0.045, 0.8, 0.1, 0.08, 0x1d1f23, "gloss");                // foot rail
    const mw = at(mlat - sgn * 0.1, mdepth);
    S.slots.push({ kind: "mirror", store: S, x: mw.x, y: FF + 1.2, ay: FF + 1.2, ar: 0.2, z: mw.z,
                   reach: RACK_REACH + 0.4, dot: 0.45, tux: tux });
    // no counter in the plan: you pay at the mirror
    if (!S.till) S.till = S.slots[S.slots.length - 1];
    S._alcove = !!fr;
    S.tux = tux;
    yield;
    const racks = yield* kit.buildSteps(group);
    if (CBZ.deviceClass === "phone" && KIT.coarse) {
      S.coarse = []; S.plain = false;
      for (const m of racks) { const f = yield* KIT.coarse(m, 0.045); if (f) { f.visible = false; group.add(f); S.coarse.push({ near: m, far: f }); } }
    }
    FIN = fin;
    if (CBZ.interiorTrackFixture && !S.island) CBZ.interiorTrackFixture("clothing-store", b, group);

    // ---- THE WINDOW (street-facing, display only) --------------------------
    // Its own group: the floor is hard-gated to "player is inside the shell"
    // (r128 cannot cull a hung garment behind an opaque wall), the window runs
    // the opposite gate and draws from the pavement in front of the glass.
    const wg = new THREE.Group();
    wg.name = "clothing-window"; wg.visible = false;
    S.winGroup = wg;
    root.add(wg);
    const wk = KIT.create().frame(cs.cx, 0, cs.cz, yaw);
    // Both window styles remain on their rail for island and narrow
    // stores that have no window plinths.
    const wlooks = wall.filter(it => it.visualId === "suit_34" || it.visualId === "suit_30" || it.visualId === "suit_31" || it.visualId === "suit_32").slice(0, 2);
    const lat0 = Math.min(halfTan - 1.1, 2.1);
    let nWin = 0;
    // (an island shop's front walk runs along that glass: no window risers there)
    if (wlooks.length && lat0 >= 1.3 && !walk) {
      for (let i = 0; i < wlooks.length; i++) {
        const lat = (i === 0 ? -1 : 1) * lat0, depth = wt + 0.75;
        const p = L2(lat, depth);
        const PR = xf(p.x, FF, p.z, 0);
        bx(wk, PR, 0, 0.14, 0, 1.1, 0.24, 0.9, FIN.mdf);                            // riser
        bx(wk, PR, 0, 0.03, 0, 1.12, 0.06, 0.92, 0x2a2622);                         // riser kick
        const WP = xf(0, 0.26, 0, (i === 0 ? 0.25 : -0.25), PR), wseed = h01(cs.cx, cs.cz, "win" + i);
        const it = wlooks[i], w = at(lat, depth);
        if (i === 0 && CBZ.createSnowboard && /powder & edge/i.test(b.shop?.name || S.lot.name || "")) {
          // A pair from the lift rack. Use the riding mesh, including the bindings.
          for (const side of [-1,1]) {
            const board = CBZ.createSnowboard();
            board.rotation.x = Math.PI / 2;
            board.position.set(side * .22, .82, 0);
            board.updateMatrix(); board.applyMatrix4(WP); board.applyMatrix4(wk.F);
            wg.add(board);
            bx(wk, WP, side*.22, .72, -.055, .06, 1.44, .06, 0x384452);
            bx(wk, WP, side*.22, 1.3, -.035, .2, .04, .06, 0x384452);
          }
        } else {
          if (dressedForm(S, wg, wk.F, WP, it.visualId, darkForms, wseed)) formPlate(wk, WP);
          else mannequin(wk, WP, lookFor(it.visualId), darkForms, wseed);
          S.slots.push(itemSlot(it, w.x, FF + 1.46, w.z, { mannequin: true, window: true }));
        }
        col(lat - 0.54, lat + 0.54, depth - 0.45, depth + 0.45, 1.9);
        // ceiling track + two spot heads aimed at the form (a lamp lens is the
        // one thing here that glows)
        const ty = CEIL - FF - 0.02;
        bx(wk, PR, 0, ty, 0.25, 1.2, 0.035, 0.05, 0x1d1f23, "gloss");
        for (const e of [-0.4, 0.4]) {
          const hx = e, hz = 0.25;
          cy(wk, PR, hx, ty - 0.06, hz, 0.01, 0.1, 0x1d1f23, "gloss");
          const ax = 0.5;                                                           // lens tilted down onto the form
          cy(wk, PR, hx, ty - 0.14, hz, 0.045, 0.14, 0x1d1f23, "gloss", ax);
          cy(wk, PR, hx, ty - 0.203, hz - 0.035, 0.036, 0.006, 0xfff1d6, "glow", ax);
        }
        nWin++;
        yield; FIN = fin;
      }
    }
    yield* wk.buildSteps(wg);
    S._window = nWin;
    if (CBZ.interiorTrackFixture && !S.island) CBZ.interiorTrackFixture("clothing-window", b, wg);
  }

  function undress(S) {
    if (S.bench) { CBZ.propUnregister?.([S.bench]); S.bench = null; }
    if (S.baked) { for (const geo of S.baked) geo.dispose(); S.baked = null; }
    if (S.making) S.making.drop();
    // the dressed forms are real rigs on the shared body cache: lift them out
    // whole before the fixture buffers are disposed
    if (S.formRigs) { S.formRigs.forEach(function (r) { if (r.parent) r.parent.remove(r); }); S.formRigs = null; }
    for (const grp of [S.group, S.winGroup]) {
      if (!grp) continue;
      if (grp.parent) grp.parent.remove(grp);
      grp.traverse(function (o) { if (o.isMesh && o.geometry && !o.geometry._shared) { try { o.geometry.dispose(); } catch (e) {} } });
    }
    if (S.cols.length && CBZ.colliders) {
      if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(S.cols);
      else {
        const set = new Set(S.cols), C = CBZ.colliders;
        let w = 0;
        for (let i = 0; i < C.length; i++) if (!set.has(C[i])) C[w++] = C[i];
        C.length = w;
        if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      }
    }
    S.coarse = null; S.plain = false;
    S.cols = []; S.group = null; S.winGroup = null; S.slots = []; S.till = null; S.dressed = false; S.near = false;
  }

  // ============================================================
  //  TAKE IT OFF THE RACK, TRY IT ON, PAY AT THE COUNTER.
  //  A garment you pick up is in your hands; the mirror or the fitting room
  //  puts what you hold on your back (the look you came in with is kept, and
  //  comes back if you put the piece down); the till takes the money and it
  //  is yours. What you are holding is the store's LEDGER, the one every
  //  shop keeps (city/shopfloor.js CBZ.shopFloor.till): head for the door
  //  with it and the clerk says so (an island clerk comes out from behind
  //  the cash wrap and stands in the doorway); walk out with it and it is
  //  stolen: yours, the clerk calls it, and it is a theft on your record,
  //  exactly as in the gun store, the pawn shop and the jeweller.
  // ============================================================
  const HAND_MAX = 4;
  const NONE = [];
  // the store whose things are in your hands, and the look you walked in with
  const HELD = { store: null, get items() { const S = HELD.store; return S && S.ledger ? S.ledger.held : NONE; } };
  function priceOf(S, name) { return Math.round(e_buy(name) * (S && S.mult || 1)); }
  function heldTotal() { return HELD.store?.ledger?.total() || 0; }
  function holding(vid) { for (const h of HELD.items) if (h.visualId === vid) return h; return null; }
  const owned = (s) => !!(CBZ.cityOwnsItem && CBZ.cityOwnsItem(s.visualId));
  function clerkOf(S) {
    const v = S && S.lot && S.lot.building && S.lot.building.vendor;
    return v && !v.dead && v.pos ? v : null;
  }
  function clerkSay(S, line) {
    const v = clerkOf(S);
    if (v && line && CBZ.speech && CBZ.speech.say) { try { CBZ.speech.say(v, line, { force: true }); } catch (e) {} }
  }
  function SF() { return CBZ.shopFloor || null; }

  // THE LEDGER: one per store, made with the store. Its clerk is the posted
  // vendor (Gang City) or the island's counter clerk (world/island_shops.js
  // hands his post over: he walks out round the cash wrap to the door).
  function ledgerFor(S, o) {
    const F = SF();
    if (!F) return null;
    o = o || {};
    const clerk = o.post && F.postedClerk ? F.postedClerk({ post: o.post, b: o.b, via: o.via, door: o.door, armed: null })
      : F.cityClerk(S.lot);
    const cs = S.cs;
    return F.till({
      clerk: clerk, where: o.where || (S.island ? "isle" : CBZ.cityPlaceKey ? CBZ.cityPlaceKey(S.lot) : "city"),
      inStore: function (x, z) { return inStore(S, x, z, 0.6); },
      // the last couple of metres to the street door
      nearDoor: function (x, z) {
        const dx = x - cs.dwx, dz = z - cs.dwz;
        const inn = dx * cs.inx + dz * cs.inz, lat = Math.abs(dx * cs.tx + dz * cs.tz);
        return inn < 2.3 && lat < 2.6;
      },
    });
  }
  // a garment off the rack as a ledger item: paid for, it is yours and you
  // wear it; walked out with, it is yours all the same (and a theft); put
  // down, the look you came in with comes back
  function itemOf(S, slot) {
    const h = { name: slot.name, visualId: slot.visualId, label: slot.label, price: priceOf(S, slot.name), tried: false, slot: slot.visualId,
      // worn, not carried: nothing a pawnbroker is ever offered
      hot: false,
      onPay: function () {
        if (CBZ.cityGrantItem) CBZ.cityGrantItem(h.visualId);
        if (CBZ.cityWear) CBZ.cityWear(h.visualId);
      },
      onSteal: function () {
        if (CBZ.cityGrantItem) CBZ.cityGrantItem(h.visualId);
        if (h.tried && CBZ.cityWear) CBZ.cityWear(h.visualId);
      },
    };
    return h;
  }

  function take(slot) {
    const S = slot.store;
    if (!S.ledger) S.ledger = ledgerFor(S, S.clerkOpts);
    if (!S.ledger) return;
    if (HELD.store && HELD.store !== S) dropAll();
    if (holding(slot.visualId)) return;
    if (HELD.items.length >= HAND_MAX) { note("Your hands are full.", 1.4); return; }
    HELD.store = S;
    S.ledger.hold(itemOf(S, slot));
    if (CBZ.sfx) CBZ.sfx("pickup");
  }
  function putBack(slot) {
    const h = holding(slot.visualId);
    if (!h || !HELD.store) return;
    HELD.store.ledger.release(h);
    if (h.tried) refreshTrial();
    if (!HELD.items.length) clearHeld();
  }
  function refreshTrial() {
    CBZ.cityTrialGarments?.(HELD.items.filter(h => h.tried).map(h => h.visualId));
  }
  function tryOn() {
    if (!HELD.items.length) return;
    for (const h of HELD.items) h.tried = true;
    refreshTrial();
    if (CBZ.sfx) CBZ.sfx("cloth");
  }
  function clearHeld() {
    HELD.store = null;
    CBZ.cityTrialGarments?.(null);
  }
  function dropAll() {
    const S = HELD.store;
    if (S && S.ledger) S.ledger.dropAll();
    clearHeld();
  }

  function pay(S) {
    if (!HELD.items.length || HELD.store !== S || !CBZ.city || !S.ledger) return;
    const items = HELD.items.slice(), total = heldTotal();
    // nobody behind the counter at all: the money is left by the till
    const nobody = !S.ledger.clerk || !S.ledger.clerk.body();
    if (!S.ledger.pay(nobody)) return;      // (short of it: the till says the price)
    let respect = 0, big = null;
    for (const h of items) { if (h.price >= 600) { respect += 3; big = h.label || h.name; } else respect += 1; }
    if (CBZ.city.addRespect) CBZ.city.addRespect(respect);
    clerkSay(S, S.tailor ? "It suits you." : "Thank you.");
    if (big && CBZ.city.big) CBZ.city.big(big + ", paid for.");
    else note("Paid " + fmt$(total) + ".", 1.6);
    clearHeld();                            // the new look is the look now
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();
  }
  // the ledger's turn each frame, for the store in your hands; its theft
  // leaves the ledger empty, and the store lets go of you
  function ledgerTick(dt) {
    const S = HELD.store;
    if (!S || !S.ledger) return;
    // The player can also pay by talking to the clerk between these ticks.
    S.ledger.tick(dt);
    if (!S.ledger.held.length) {
      clearHeld();
      if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();
    }
  }

  // ---- THE RACKS ARE CANDIDATES (city/interactions.js registerFixtures) -----
  // Every garment, form, the mirror, the booth and the till is a thing in the
  // registry: E does the best verb on the one you look at, Q / a tap on it
  // shows its verbs. No private prompt and no private E listener.
  function inStore(S, px, pz, lip) {
    const B = S && S.cs && S.cs.bounds;
    const m = lip == null ? 1.5 : lip;
    return !!B && px >= B.minX - m && px <= B.maxX + m && pz >= B.minZ - m && pz <= B.maxZ + m;
  }
  const _list = [];
  let fixturesWired = false;
  function wireFixtures() {
    if (fixturesWired || !CBZ.interactions || !CBZ.interactions.registerFixtures) return;
    fixturesWired = true;
    const isItem = (s) => s.kind === "item";
    const mirrorish = (s) => s.kind === "mirror" || s.kind === "booth";
    CBZ.interactions.registerFixtures({
      id: "clothes-rack", kind: "clothes-rack", prio: 9, islands: true, thumb: true,
      list: function (ctx, px, pz) {
        _list.length = 0;
        for (const S of STORES) if (S.dressed && S.near && inStore(S, px, pz, 0)) {
          for (const s of S.slots) _list.push(s);
        }
        return _list.length ? _list : null;
      },
      reach: function (s) { return s.reach || RACK_REACH; },
      dot: function (s) { return s.dot || RACK_DOT; },
      name: function (s) {
        if (s.kind === "till") return HELD.items.length ? "Counter" : "";
        if (mirrorish(s)) return s.kind === "booth" ? "Fitting room" : "Mirror";
        return (s.label || s.name) + (owned(s) ? "" : "  " + fmt$(priceOf(s.store, s.name)));
      },
      verbs: [
        { id: "clothes-wear", slot: "e", prio: 5, label: "Wear", canShow: (s) => isItem(s) && owned(s) && !holding(s.visualId), onSelect: function (s) { if (CBZ.cityWear) CBZ.cityWear(s.visualId); } },
        { id: "clothes-take", slot: "e", prio: 5, label: "Take", canShow: (s) => isItem(s) && !owned(s) && !holding(s.visualId), onSelect: take },
        { id: "clothes-putback", slot: "e", prio: 5, label: "Put back", canShow: (s) => isItem(s) && !!holding(s.visualId), onSelect: putBack },
        { id: "clothes-fit", slot: "e", prio: 6, label: "Try on",
          canShow: s => isItem(s) && s.mannequin && !owned(s) && !holding(s.visualId)?.tried,
          onSelect: s => { if (!holding(s.visualId)) take(s); if (holding(s.visualId)) tryOn(); } },
        { id: "clothes-tryon", slot: "e", prio: 6, label: "Try on",
          canShow: (s) => mirrorish(s) && HELD.store === s.store && HELD.items.some(function (h) { return !h.tried; }), onSelect: tryOn },
        // AT THE MIRROR, WHAT YOU OWN: each piece is a verb (put it on, take it
        // off), and the store's tuxedo comes off its form here. Round the
        // wheel, or a tap on the glass. (This was the "Wardrobe" panel: a
        // numbered HTML list.)
        ...mirrorVerbs(),
        { id: "clothes-pay", slot: "e", prio: 7, label: () => "Pay " + fmt$(heldTotal()),
          canShow: (s) => s === (s.store && s.store.till) && HELD.store === s.store && HELD.items.length > 0, onSelect: (s) => pay(s.store) },
      ],
    });
  }

  // ============================================================
  //  THE MIRROR: what you own, to put on or take off (the verbs above), and
  //  the store's apex piece (the tuxedo) to take to the counter.
  // ============================================================
  // the owned composables, the worn ones marked
  function ownedRows() {
    const e = econ();
    const list = (e && e.itemsByTag) ? e.itemsByTag("clothing").concat(e.itemsByTag("western")) : [];
    const fit = (CBZ.cityFitGet && CBZ.cityFitGet()) || { items: [] };
    const wornSet = {};
    const current = g.cityWornOutfit;
    if (current?.western) current.western.forEach(id => { wornSet[id] = true; });
    else if (current?.itemId) wornSet[current.itemId] = true;
    else if (!current || current.composite || current.id === "street")
      (fit.items || []).forEach(id => { wornSet[id] = true; });
    const rows = [];
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (!it || !it.visualId) continue;
      const sp = CBZ.cityComposableSpec && CBZ.cityComposableSpec(it.visualId);
      if (!sp || sp.painted === "tuxedo") continue;                 // the tuxedo has its own verb
      if (!(CBZ.cityOwnsItem && CBZ.cityOwnsItem(it.visualId))) continue;
      if (holding(it.visualId)) continue;              // on trial, not yours yet
      rows.push({ visualId: it.visualId, label: it.label, slot: sp.slot || "item", worn: !!wornSet[it.visualId] });
    }
    return rows;
  }
  function tuxLabel(t) { return String(t.label || t.name).replace(" (Composable)", ""); }
  let _mirAt = -1, _mir = [];
  function mirrorRows() {
    const now = CBZ.now || 0;
    if (_mirAt >= 0 && now - _mirAt < 250) return _mir;
    _mirAt = now; _mir = ownedRows();
    return _mir;
  }
  function mirrorVerbs() {
    const asIs = function (s) { const VW = CBZ.cityVerbWord; if (VW && VW.keep) VW.keep(s); return s; };
    const out = [];
    /* CHANGE: the mirror asks what part of him (Top / Trousers / Neck), then his own pieces; three words at the most at every
       step; by what they are past that. */
    const GROUPS = [["Top", { shirt: 1, jacket: 1, outfit: 1 }], ["Trousers", { legs: 1 }], ["Accessories", { neck: 1 }]];
    const piece = (r) => ({ id: "clothes-own-" + r.visualId, label: asIs((r.worn ? "Take off the " : "Put on the ") + r.label),
      fn: () => { _mirAt = -1; if (r.worn) { if (CBZ.cityUnwear) CBZ.cityUnwear(r.visualId); } else if (CBZ.cityWear) CBZ.cityWear(r.visualId); } });
    // three at the most: by what they are (Shirts / Jackets / Ties), and past that by the alphabet ("Navy to Tan")
    const bits = (L) => {
      if (L.length <= 3) return L.map(piece);
      const n = Math.ceil(L.length / 3), C = []; L = L.slice().sort((a, b) => String(a.label).localeCompare(b.label));
      for (let i = 0; i < L.length; i += n) C.push(L.slice(i, i + n));
      return C.map((c) => (c.length === 1 ? piece(c[0]) : { id: "clothes-range-" + c[0].visualId, label: String(c[0].label).split(" ")[0] + " to " + String(c[c.length - 1].label).split(" ")[0], next: () => bits(c) }));
    };
    const sub = (id, label, P, parts) => {
      if (P.length <= 3 || parts.length < 2) return P.length === 1 ? piece(P[0]) : { id: id, label: label, next: () => bits(P) };
      return { id: id, label: label, next: () => parts.map((q) => sub(id + "-" + q[0].toLowerCase(), q[0], q[1], [])) };
    };
    function changeSet() {
      const rows = mirrorRows().slice(), W = [];
      for (const G of GROUPS) {
        const P = rows.filter((r) => G[1][r.slot] || (G[0] === "Accessories" && !GROUPS.some((H) => H[1][r.slot]))); if (!P.length) continue;
        const parts = G[0] === "Top" ? [["Shirts", P.filter((r) => r.slot === "shirt")], ["Jackets", P.filter((r) => r.slot === "jacket")], ["Outfits", P.filter((r) => r.slot === "outfit")]].filter((q) => q[1].length) : G[0] === "Accessories" ? [["Ties", P.filter((r) => r.slot === "neck")], ["Shoes and the rest", P.filter((r) => r.slot !== "neck")]].filter((q) => q[1].length) : [];
        W.push(sub("clothes-group-" + G[0].toLowerCase(), G[0], P, parts));
      }
      return W;
    }
    out.push({ id: "clothes-change", slot: "e", prio: 5, label: "Change",
      canShow: (s) => (s.kind === "mirror" || s.kind === "booth") && !!mirrorRows().length, onSelect: () => {}, next: () => changeSet() });
    const tuxSlot = (S) => { const t = S.tux; return { store: S, name: t.name, visualId: t.visualId, label: tuxLabel(t) }; };
    out.push({ id: "clothes-tux", slot: "e", prio: 4,
      canShow: (s) => s.kind === "mirror" && !!(s.store && s.store.tux),
      label: (s) => {
        const t = s.store.tux;
        if (holding(t.visualId)) return asIs("Put back the " + tuxLabel(t));
        if (CBZ.cityOwnsItem && CBZ.cityOwnsItem(t.visualId)) return asIs("Put on the " + tuxLabel(t));
        return asIs("Take the " + tuxLabel(t) + " " + fmt$(priceOf(s.store, t.name)));
      },
      onSelect: (s) => {
        const t = s.store.tux, slot = tuxSlot(s.store);
        if (holding(t.visualId)) putBack(slot);
        else if (CBZ.cityOwnsItem && CBZ.cityOwnsItem(t.visualId)) { if (CBZ.cityWear) CBZ.cityWear(t.visualId); }
        else take(slot);
      } });
    return out;
  }

  // (another store's mirror asks the same way: what is his, on or off)
  CBZ.clothingMirrorVerbs = (pre) => mirrorVerbs().filter((v) => v.id === "clothes-change").map((v) => Object.assign({}, v, { id: pre + v.id }));

  function isHostDown(lot, b) {
    const bb = b || (lot && lot.building) || null;
    const g0 = bb && bb.group;
    const rb = g0 && g0.userData && g0.userData.bld;
    if (CBZ.isBuildingDown) {
      if (CBZ.isBuildingDown(lot, bb)) return true;
      if (rb && rb !== bb && CBZ.isBuildingDown(lot, rb)) return true;
    }
    if (lot && lot.demolished) return true;
    if (bb && (bb._tornDown || bb.fallen)) return true;
    if (rb && (rb._tornDown || rb.fallen)) return true;
    if (g0 && g0.userData && (g0.userData._cbzDown || g0.userData._cbzGroupHidden)) return true;
    if (g0 && !g0.visible && !g0._cbzFarcullHid) return true;
    return false;
  }
  function sameSite(b1, b2) {
    if (!b1 || !b2) return false;
    if (b1 === b2) return true;
    return Math.abs((b1.ox || 0) - (b2.ox || 0)) < 0.05 && Math.abs((b1.oz || 0) - (b2.oz || 0)) < 0.05;
  }
  function matchStoreHost(S, lot, b, realB) {
    if (!S) return false;
    const sb = S.lot && S.lot.building;
    if (lot && S.lot === lot) return true;
    if (sb && ((b && sameSite(sb, b)) || (realB && sameSite(sb, realB)))) return true;
    const refB = realB || b || (lot && lot.building);
    if (refB && S.cx != null && S.cz != null) {
      const ox = refB.ox != null ? refB.ox : (lot ? lot.cx : null);
      const oz = refB.oz != null ? refB.oz : (lot ? lot.cz : null);
      if (ox != null && oz != null && Math.abs(S.cx - ox) <= (refB.w || 16) * 0.5 + 2 && Math.abs(S.cz - oz) <= (refB.d || 16) * 0.5 + 2) return true;
    }
    return false;
  }

  // ---- Gang City's store: find the lot + frame it (self-healing) -------------
  const CITY = newStore();
  function ensureCity() {
    const S = CITY;
    const arena = CBZ.city && CBZ.city.arena;
    if (S.built) {
      if (S.arena === arena && !isHostDown(S.lot, S.lot && S.lot.building)) return true;
      undress(S);
      if (HELD.store === S) dropAll();
      S.built = false; S.lot = null; S.cs = null; S.tux = null; S.ledger = null;
      const i = STORES.indexOf(S); if (i >= 0) STORES.splice(i, 1);
      if (S.arena === arena) return false;
    }
    if (!arena || !econ() || !CBZ.cityComposableSpec) return false;
    if (S.noLotArena === arena) return false;
    let lot = arena.clothingLot || null;
    if (!(lot && lot.building && lot.building.shop && lot.building.shop.kind === "clothing")) {
      lot = null;
      const lots = arena.lots || [];
      for (let i = 0; i < lots.length; i++) {
        const L = lots[i];
        if (L && L.building && L.building.shop && L.building.shop.kind === "clothing") { lot = L; break; }
      }
      if (!lot && lots.length) { S.noLotArena = arena; return false; }
    }
    if (!lot || isHostDown(lot, lot.building)) return false;
    frameStore(S, lot);
    S.arena = arena;
    // THE FLOOR IS DRESSED WHEN YOU COME DOWN THE STREET, not at the city
    // boot: the racks, forms and window (6.4 MB of merged geometry, drawn only
    // from the door) were built at the boot for a shop that is usually a
    // district away, and held, hidden, never uploaded (dress() below)
    S.cx = S.cs.cx; S.cz = S.cs.cz; S.dressed = false;
    S.built = true;
    STORES.push(S);
    return true;
  }
  // the store's frame on its lot (Gang City's outfitter and every town's)
  function frameStore(S, lot) {
    // derive the walkable bounds + door frame (no buildings.js anchor for
    // clothing — compute the gunstore-style inward/tangent units ourselves).
    const b = lot.building;
    const w = num(b.w, lot.w - 2 || 10), d = num(b.d, lot.d - 2 || 10);
    // (a planned room carries the shell's own inward normal: a town lot's
    //  b.door holds the OUTWARD one, Gang City's the inward)
    const door = (b.shopPlan && b.shopPlan.kind === "clothing") ? { nx: b.shopPlan.inx, nz: b.shopPlan.inz } : (b.door || { nx: 1, nz: 0 });
    const inx = door.nx || 0, inz = door.nz || 0;        // inward normal
    const tgx = -inz, tgz = inx;                         // wall tangent
    const halfIn = (inx !== 0 ? w : d) / 2;              // door wall → far wall
    const halfTan = (inx !== 0 ? d : w) / 2;             // half the door wall (lateral)
    const WT = num(b.wt, 0.4);
    // the VISIBLE floor is the fit-out's finish laid over the slab top; the
    // ceiling is the fit-out's plane under the slab above
    const slab = (Array.isArray(b.floorTops) && b.floorTops[0] != null) ? b.floorTops[0] : 0.14;
    const next = (Array.isArray(b.floorTops) && b.floorTops[1] != null) ? b.floorTops[1] : slab + num(b.FH, 3.2);
    const cx = num(b.ox, lot.cx), cz = num(b.oz, lot.cz);
    S.lot = lot;
    S.cs = {
      name: b.name || "Threads & Drip",
      cx: cx, cz: cz, inx, inz, tx: tgx, tz: tgz, halfIn, halfTan, wt: WT,
      ff: slab + 0.06, ceil: next - 0.212,
      // the centre of the DOOR WALL, in world — the window gate measures how far
      // out on the pavement you are from this point.
      dwx: cx - inx * halfIn, dwz: cz - inz * halfIn,
      bounds: { minX: cx - w / 2 + WT, maxX: cx + w / 2 - WT, minZ: cz - d / 2 + WT, maxZ: cz + d / 2 - WT },
    };
    // A PLANNED SHOP (city/gunstore.js CBZ.shopRoomPlan, on the shell record):
    // the store is a room in the shell, not the shell. It hung its forty
    // garments down the walls of a 27 m hall, two metres apart, its slatwall
    // across the street windows. The frame below is that room's: the same
    // record, measured to the room's own walls (the shell's front wall, the
    // partitions city/shopplans.js stands), the fitting room in the corner
    // away from the stockroom door.
    const RP = b.shopPlan, SPL = CBZ.shopPlans;
    if (RP && RP.kind === "clothing" && SPL) {
      const R = SPL.room(RP, cx, cz);
      const hIn = (RP.SD + RP.wt) / 2, hTan = (RP.ub - RP.ua) / 2 + RP.wt;
      const c = R.w((RP.ua + RP.ub) / 2, hIn);
      S.cs.cx = c.x; S.cs.cz = c.z; S.cs.halfIn = hIn; S.cs.halfTan = hTan; S.cs.wt = RP.wt;
      S.cs.dwx = c.x - inx * hIn; S.cs.dwz = c.z - inz * hIn;
      S.cs.bounds = R.bounds;
      S.cs.fitSide = -1;
    }
  }
  /* THE TOWNS' OUTFITTERS: the same room (city/towngen.js plans a town
     clothing shop with CBZ.shopRoomPlan as city/buildings.js plans Gang
     City's). A store per lot, made when you come within reach of it and let
     go (its racks freed) when you are far off again or its town is freed. */
  const TOWN = new Map();
  const TOWN_MAKE_R = 150, TOWN_FREE_R = 230;
  let townScanT = 0, townArena = null;
  function dropTown(S, lot) {
    if (HELD.store === S) dropAll();
    undress(S);
    S.built = false;
    const i = STORES.indexOf(S); if (i >= 0) STORES.splice(i, 1);
    TOWN.delete(lot);
  }
  function townStores(dt, live) {
    if (!live) { if (TOWN.size) TOWN.forEach(dropTown); return; }
    townScanT -= dt;
    if (townScanT > 0) return;
    townScanT = 0.8;
    const arena = CBZ.city && CBZ.city.arena, P = CBZ.player;
    if (!arena || !P || !econ() || !CBZ.cityComposableSpec) return;
    if (townArena !== arena) { TOWN.forEach(dropTown); townArena = arena; }   // a new run: a new city
    TOWN.forEach(function (S, lot) {
      const b = lot.building, gone = !b || !b.group || !b.group.parent || isHostDown(lot, b);
      if (gone || Math.hypot(P.pos.x - lot.cx, P.pos.z - lot.cz) > TOWN_FREE_R) {
        if (!gone && HELD.store === S) return;           // goods in your hands: keep it
        dropTown(S, lot);
      }
    });
    const lots = arena.shopLots || [];
    for (let i = 0; i < lots.length; i++) {
      const L = lots[i];
      if (!L || !L.town || TOWN.has(L) || CITY.lot === L) continue;
      const b = L.building;
      if (!b || !b.shop || b.shop.kind !== "clothing" || !b.shopPlan || !b.group || !b.group.parent || isHostDown(L, b)) continue;
      if (Math.hypot(P.pos.x - L.cx, P.pos.z - L.cz) > TOWN_MAKE_R) continue;
      try {
        const trade = CBZ.shopTrade ? CBZ.shopTrade(L) : null, tailor = !!(trade && trade.tailor);
        const S = newStore({ arena: arena, tailor: tailor, mult: tailor ? 1.4 : 1 });
        frameStore(S, L);
        S.cx = S.cs.cx; S.cz = S.cs.cz; S.built = true;
        STORES.push(S);
        TOWN.set(L, S);
      } catch (e) { console.error("[town outfitter]", e); }
    }
  }
  const PHONE = CBZ.deviceClass === "phone";
  // (a phone lets go of the racks, 4 to 6 MB, when he has left the street: past the painting's return to its windows, with room to turn back)
  const UNDRESS_R = PHONE ? ((CBZ.roomVeil && CBZ.roomVeil.far) || 34) + 22 : 0;
  function dress(S, now) {
    if (!S.built || S.dressed || isHostDown(S.lot, S.lot && S.lot.building)) return;
    SF().stand(S, buildDisplays, now);
  }

  /* ---- AN ISLAND OUTFITTER OR TAILOR ------------------------------------------
     CBZ.clothingStoreMount(lot, opts) -> { store, dispose }
       lot.building: { counter (WORLD {x, z, w, d, top, tx, tz, inx, inz}),
         vendor (the clerk, a getter), clearFloorPoint(dx, dz, pad) (world
         offsets from ox/oz), ox, oz }
       opts.cs: the room's frame, the same record ensureCity derives ({cx, cz,
         inx, inz, tx, tz, halfIn, halfTan, wt, ff, ceil, dwx, dwz, bounds,
         walk, fitSide, heroSide}); opts.tailor; opts.root (the island's);
       opts.post / b / via / door / where: the clerk at the cash wrap (CBZ.
         islandVenue.staff's post), the building, his way round the wrap to
         the street door (CBZ.shopFloor.clerkRoute), the island's key. */
  CBZ.clothingStoreMount = function (lot, opts) {
    opts = opts || {};
    if (!lot || !lot.building || !opts.cs) return null;
    const S = newStore({ lot: lot, cs: opts.cs, root: opts.root || null, island: true,
      tailor: !!opts.tailor, mult: opts.tailor ? 1.4 : 1,
      clerkOpts: opts.post ? { post: opts.post, b: opts.b, via: opts.via, door: opts.door, where: opts.where } : null });
    S.cx = S.cs.cx; S.cz = S.cs.cz; S.built = true;
    STORES.push(S);
    return {
      store: S,
      dispose: function () {
        if (HELD.store === S) dropAll();
        if (S.ledger && S.ledger.clerk && S.ledger.clerk.standDown) S.ledger.clerk.standDown();
        undress(S);
        S.built = false;
        const i = STORES.indexOf(S); if (i >= 0) STORES.splice(i, 1);
      },
    };
  };

  // ---- per-frame --------------------------------------------------------------
  SF().part(STORES, dress, function () { townScanT = 0; townStores(0, true); });
  CBZ.onThirdDriving(38.6, function (dt) {
    const econOn = !!g && (CBZ.economyMode ? CBZ.economyMode(g.mode) : g.mode === "city");
    const cityOn = econOn && (CBZ.cityArenaLive ? CBZ.cityArenaLive() : (g.mode === "city"));
    if (cityOn) ensureCity();
    townStores(dt, cityOn);
    if (!econOn) {
      for (const S of STORES) { if (S.group) S.group.visible = false; if (S.winGroup) S.winGroup.visible = false; S.near = false; }
      if (HELD.items.length) dropAll();
      return;
    }
    if (!STORES.length) return;
    wireFixtures();
    const P = CBZ.player;
    for (let si = STORES.length - 1; si >= 0; si--) {
      const S = STORES[si];
      const down = isHostDown(S.lot, S.lot && S.lot.building);
      const live = !down && (S.island || cityOn);
      if (!live) {
        if (S.group) S.group.visible = false;
        if (S.winGroup) S.winGroup.visible = false;
        S.near = false;
        if (down) {
          if (HELD.store === S) dropAll();
          if (S.dressed || (S.cols && S.cols.length)) undress(S);
        }
        continue;
      }
      const far = SF().range(S), over = PHONE && (CBZ.cityArmorActive && CBZ.cityArmorActive() || Math.abs((P.pos.y || 0) - ((S.cs && S.cs.ff) || 0)) > 12);
      if (!S.dressed && far && !over && CBZ.storeFixtureKit && CBZ.cityComposableSpec && econ()) dress(S);
      else if (UNDRESS_R && S.off > UNDRESS_R && (S.dressed || S.making) && HELD.store !== S) undress(S);
      /* WHAT HANGS IN THERE IS SEEN FROM THE STREET, through its glass, as in any outfitter's. The racks were drawn only for
         who stood inside: one walked through the door and forty garments came. (They had been hidden for a tag that hung in
         the air outside, "White Trousers $80": a garment is offered only to who is inside, `near`.) Where he can see in at
         all: from inside, at the door, from the side with the glass. */
      const inside = inStore(S, P.pos.x, P.pos.z, 1.2), near = S.dressed && inside, b0 = S.lot && S.lot.building, E = CBZ.camera && CBZ.camera.position;
      const see = S.dressed && far > 1 && (inside || S.off < 3 || S.island || !b0 || !!b0.frameYaw || !CBZ.roomGlass || CBZ.roomGlass(b0, P.pos.x, P.pos.z) || !!E && CBZ.roomGlass(b0, E.x, E.z));
      if (S.group && S.group.visible !== see) S.group.visible = see;
      if (S.winGroup && S.winGroup.visible !== see) S.winGroup.visible = see;
      // (past twenty metres their folds are under a pixel: the plainer racks, storeFixtureKit.coarse)
      if (S.coarse && see) { const plain = S.off > (S.plain ? 19 : 20); if (plain !== S.plain) { S.plain = plain; for (const c of S.coarse) { c.near.visible = !plain; c.far.visible = plain; } } }
      S.near = near;
    }
    // what is in your hands: out of the door with it is the clerk's business;
    // dead, or the store gone, it simply drops
    const H = HELD.store;
    if (H) {
      if (P.dead || STORES.indexOf(H) < 0) dropAll();
      else ledgerTick(dt);
    }
    // the island clerks keep their own time (out in the doorway, back again)
    for (const S of STORES) if (S.ledger && S.ledger.clerk && S.near) S.ledger.clerk.tick(dt);
  });
  if (CBZ.onBuildingDown) CBZ.onBuildingDown(function (lot, b, realB) {
    for (let i = STORES.length - 1; i >= 0; i--) {
      const S = STORES[i];
      if (!matchStoreHost(S, lot, b, realB)) continue;
      if (HELD.store === S) dropAll();
      undress(S);
      S.built = false;
      if (S === CITY) { S.lot = null; S.cs = null; S.tux = null; S.ledger = null; }
      if (S.lot && TOWN.get(S.lot) === S) TOWN.delete(S.lot);
      const idx = STORES.indexOf(S); if (idx >= 0) STORES.splice(idx, 1);
    }
  });

  // ---- public hooks (interact/shops feature-detect; harness drives) ----------
  // is the store live (for this lot)? interact.js hides the clerk's "Browse the
  // racks" verb when it is, so the in-world racks are the ONE way to shop here.
  function storeOfLot(lot) { for (const S of STORES) if (S.built && S.lot && (!lot || S.lot === lot)) return S; return null; }
  CBZ.cityClothingLive = function (lot) { return !!storeOfLot(lot); };
  // and over the counter (city/shops.js): the cheapest he does not own yet, taken off its hanger for him
  (CBZ.counterGoods = CBZ.counterGoods || []).push(function (lot) {
    const S = lot && lot.kind === "clothing" ? storeOfLot(lot) : null, L = []; if (!S || !S.dressed || HELD.items.length) return null;
    const seen = new Set();
    for (const s of S.slots) if (s.kind === "item" && !owned(s) && !seen.has(s.visualId)) {
      seen.add(s.visualId);
      const n = priceOf(S, s.name);
      L.push({ name: s.label || s.name, price: n, sell: function () {
        if ((CBZ.game.cash | 0) < n) return false;
        take(s); if (!holding(s.visualId)) return false;
        pay(S); return owned(s);
      } });
    }
    return L;
  });
  CBZ.cityClothingLot = function () { return (CITY.built && CITY.lot) || null; };
  // what you are holding and haven't paid for (the HUD, a probe)
  CBZ.clothingHeld = function () {
    return { items: HELD.items.map(function (h) { return { name: h.name, label: h.label, price: h.price, tried: h.tried }; }),
             total: heldTotal(), theft: !!(HELD.store && HELD.store.ledger && HELD.store.ledger.warned),
             store: HELD.store ? (HELD.store.island ? "island" : "city") : null };
  };
  // headless/harness handle: take a named piece off the nearest dressed store's
  // floor and pay for it at its counter (the same two verbs a player uses).
  CBZ.cityClothingBuy = function (labelOrName) {
    const P = CBZ.player;
    let best = null, bd = 1e18;
    if (CITY.built || ensureCity()) { /* the city store counts too */ }
    for (const S of STORES) { const d = P ? Math.hypot(P.pos.x - S.cx, P.pos.z - S.cz) : 0; if (d < bd) { bd = d; best = S; } }
    if (!best) return false;
    dress(best, true);
    let slot = best.slots.find((x) => x.kind === "item" && (x.name === labelOrName || x.label === labelOrName));
    if (!slot && best.tux && (best.tux.name === labelOrName || best.tux.label === labelOrName || labelOrName === "Tuxedo"))
      slot = { store: best, name: best.tux.name, visualId: best.tux.visualId, label: "Tuxedo" };
    if (!slot) return false;
    if (owned(slot)) { if (CBZ.cityWear) CBZ.cityWear(slot.visualId); return true; }
    take(slot);
    if (!holding(slot.visualId)) return false;
    pay(best);
    return owned(slot);
  };
  CBZ.cityClothingState = function () {
    if (!CITY.built) return null;
    dress(CITY, true);
    return {
      lot: !!CITY.lot,
      items: CITY.slots.filter((s) => s.kind === "item").map((s) => ({
        name: s.name, visualId: s.visualId, price: priceOf(CITY, s.name), drip: s.drip,
        owned: owned(s), mannequin: !!s.mannequin })),
      tux: CITY.tux ? { name: CITY.tux.name, visualId: CITY.tux.visualId, price: priceOf(CITY, CITY.tux.name) } : null,
      held: CBZ.clothingHeld(),
      // where the mirror stands, and what it offers you right now
      mirror: (function () { const m = CITY.slots.find((s) => s.kind === "mirror"); return m ? { x: m.x, y: m.y, z: m.z } : null; })(),
      mirrorVerbs: (function () {
        const m = CITY.slots.find((s) => s.kind === "mirror"); if (!m) return [];
        return mirrorVerbs().filter((v) => v.canShow(m)).map((v) => typeof v.label === "function" ? v.label(m) : v.label);
      })(),
    };
  };
  // EXPORT ONLY (a gate/probe calls this; nothing in the game does). What the
  // store actually STANDS, so a dressing regression is a number and not a
  // screenshot: display forms, the street window, how many hanging runs the
  // catalog got spread over, and the whole group's real mesh count — the last
  // one is the perf ceiling this file has to live under.
  CBZ.cityClothingDressAudit = function (which) {
    const S = which === "island" ? STORES.find(function (x) { return x.island; }) : CITY;
    if (!S || !S.built) return null;
    dress(S, true);
    let meshes = 0, sprites = 0, winMeshes = 0;
    const count = function (o) { if (o.isMesh) meshes++; else if (o.isSprite) sprites++; };
    if (S.group) S.group.traverse(count);
    if (S.winGroup) { S.winGroup.traverse(count); S.winGroup.traverse(function (o) { if (o.isMesh) winMeshes++; }); }
    const items = S.slots.filter((s) => s.kind === "item");
    return {
      heroForms: S._forms | 0,               // styled display forms at the entrance
      windowForms: S._window | 0,            // street-facing forms behind the glass
      mannequins: (S._forms | 0) + (S._window | 0),
      runs: S._runs | 0, gondola: !!S._gondola, alcove: !!S._alcove,
      hangers: items.filter(s => !s.mannequin).length, // garments on a rail (vs on a form)
      slots: S.slots.length, items: items.length, till: !!S.till, tailor: !!S.tailor,
      meshes: meshes, winMeshes: winMeshes, sprites: sprites,
      winVisible: !!(S.winGroup && S.winGroup.visible), stores: STORES.length,
    };
  };
})();
