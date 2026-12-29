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

   THE ROOM, built like a real menswear floor:
     • side walls: open wardrobes between the windows (a back, two sides, a
       lit top), a rail each side of one garment hung face out, and one of
       them with shelves of folded shirts and ties;
     • rails on wheels down a deep room;
     • three dressed display forms by the door, two more in the window under
       a ceiling track with spot heads;
     • a table of folded stacks, the cash wrap dressed with the store
       fixture kit (cladding, worktop, till, card reader, bags);
     • a fitting room with solid partition walls, a curtain on a ceiling
       track, a bench and a hook, and the full-length mirror beside it.
   EVERY GARMENT IS THE ONE HE WILL WEAR (city/hungclothes.js): the game's own
   clothes let down onto hangers, laid folded on a shelf, or on a form (the
   body everybody has). They were flat shapes cut out and hung against the
   wall, which from the door were suits painted on it. One that is taken is
   gone from its hanger until it is put back.
   Every fixture merges through CBZ.storeFixtureKit (gunstore.js) into a
   handful of meshes per finish; the floor group only draws while you are in
   the shell or its glass shows it.

   Stock + prices come from cityEcon.itemsByTag("clothing"). Buying routes
   through CBZ.city.spend → CBZ.cityGrantItem → CBZ.cityWear.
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
  const RAIL_Y = 1.72;       // the rails, above the finished floor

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
  // what a TAILOR stocks: the cut pieces, not the streetwear
  function tailored(id, sp) { return sp.painted ? /^(suit|tuxedo)$/.test(sp.painted) : sp.slot === "legs" || sp.slot === "neck" || sp.slot === "jacket" && !/bomber/.test(id) || sp.slot === "shirt" && /collar/.test(id); }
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
      if (tailor && !tailored(it.visualId, sp)) continue;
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
    for (let i = wall.length - 1; i >= 0 && forms.length < HERO_FORMS; i--) if (/^suit_/.test(wall[i].visualId)) forms.push(wall.splice(i, 1)[0]);
    wall.push(...jackets);
    wall.sort(function (a, b) {
      const ia = SLOT_ORDER.indexOf(a._slot), ib = SLOT_ORDER.indexOf(b._slot);
      const ra = ia < 0 ? 99 : ia, rb = ib < 0 ? 99 : ib;
      if (ra !== rb) return ra - rb;
      return (a._hue - b._hue) || (a.name < b.name ? -1 : 1);
    });
    tux.sort(function (a, b) { return e_buy(b.name) - e_buy(a.name); });
    return { wall: wall.concat(tux.slice(1)), forms, tux: tux[0] || null };
  }

  // ---- geometry cache: unit primitives (never disposed) ---
  const GEO = {};
  function unitBox() { return GEO.box || (GEO.box = new THREE.BoxGeometry(1, 1, 1)); }
  function unitCyl(ratio, seg) {
    const k = "cyl" + (ratio == null ? 1 : ratio).toFixed(3) + "_" + (seg || 10);
    return GEO[k] || (GEO[k] = new THREE.CylinderGeometry(ratio == null ? 1 : ratio, 1, 1, seg || 10));
  }
  function unitSph() { return GEO.sph || (GEO.sph = new THREE.SphereGeometry(1, 12, 8)); }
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

  const CHROME = 0x9298a0, BLACK_H = 0x1d1f23;

  /* ---- THE FORM WEARS THE REAL GARMENT ------------------------------------
     A dressed form is the game's own body (CBZ.human.build, the rig every
     person in the city is) put through the one wear path the mirror uses on
     YOU (cityDisplayGarment with this visualId), so the jacket on the form
     is the jacket's own atlas, lapels, shell and cuffs, on a real torso,
     over his own shoes. It is finished as a display form: gloss white (or a
     tailor's dark) "skin", no face, no hair, standing on the steel plate.
     Built once with the floor (lazily, at the door) and never animated; the
     rig's geometry is the shared cache every body uses, so undress() lifts
     it out before it disposes the fixture buffers. */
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
  const FIN_SHOP = { mdf: 0xe9e5dc, slat: 0xd9d4ca, groove: 0xb9b3a8, oak: 0x8a6a4a, clad: 0x4a3a2c, trim: 0xb9a27a, front: 0xd8d2c6 };
  const FIN_TAILOR = { mdf: 0x3b2a1f, slat: 0x4a3326, groove: 0x2a1b12, oak: 0x5e3b22, clad: 0x2a1b12, trim: 0xb08a4a, front: 0x4a3022 };
  let FIN = FIN_SHOP;
  const DEEP = 0.6;                          // a wardrobe, from the wall: his shoulders and a hand
  // AN OPEN WARDROBE on a side wall (local frame: centred on the wall's face at x = 0, the room toward +Z)
  // (short clothes: drawers under them)
  function wardrobe(k, P, w, drawers) {
    if (drawers) {
      const n = Math.max(1, Math.round(w / 0.8)), dw = (w - 0.06) / n;
      bx(k, P, 0, 0.33, DEEP / 2 - 0.03, w - 0.05, 0.42, DEEP - 0.1, FIN.clad); bx(k, P, 0, 0.55, DEEP / 2 - 0.01, w - 0.05, 0.024, DEEP - 0.04, FIN.oak, "gloss");
      for (let i = 0; i < n; i++) for (const y of [0.225, 0.435]) { const x = (i - (n - 1) / 2) * dw; bx(k, P, x, y, DEEP - 0.07, dw - 0.014, 0.198, 0.022, FIN.front, "gloss"); cy(k, P, x, y, DEEP - 0.044, 0.006, 0.12, FIN.trim, "metal", 0, 0, Math.PI / 2); for (const e of [-0.055, 0.055]) cy(k, P, x + e, y, DEEP - 0.052, 0.004, 0.02, FIN.trim, "metal", Math.PI / 2); }
    }
    bx(k, P, 0, 1.14, 0.011, w, 2.08, 0.022, FIN.mdf);
    bx(k, P, 0, 0.05, DEEP / 2 - 0.02, w, 0.1, DEEP - 0.06, 0x2a2622);
    bx(k, P, 0, 0.112, DEEP / 2, w, 0.024, DEEP, FIN.oak, "gloss");
    for (const e of [-1, 1]) bx(k, P, e * (w / 2 - 0.012), 1.14, DEEP / 2, 0.024, 2.06, DEEP, FIN.oak, "gloss");
    bx(k, P, 0, 2.185, DEEP / 2, w, 0.03, DEEP, FIN.oak, "gloss");
    bx(k, P, 0, 2.164, DEEP - 0.05, w - 0.06, 0.012, 0.026, 0xfff1d6, "glow");
  }
  // a rail along the wall from x0 to x1, z out of it, held at both ends
  function wallRail(k, P, x0, x1, z) {
    cy(k, P, (x0 + x1) / 2, RAIL_Y, z, 0.0125, x1 - x0, CHROME, "metal", 0, 0, Math.PI / 2);
    for (const x of [x0 + 0.01, x1 - 0.01]) { cy(k, P, x, RAIL_Y, z / 2, 0.009, z, CHROME, "metal", Math.PI / 2); bx(k, P, x, RAIL_Y, 0.026, 0.03, 0.07, 0.01, CHROME, "metal"); }
  }
  // one arm straight out of the wall, for what hangs face out
  function wallArm(k, P, x, reach) {
    bx(k, P, x, RAIL_Y, 0.026, 0.035, 0.09, 0.01, CHROME, "metal");
    cy(k, P, x, RAIL_Y, reach / 2 + 0.02, 0.0125, reach, CHROME, "metal", Math.PI / 2);
    sph(k, P, x, RAIL_Y, reach + 0.02, 0.017, 0.017, 0.017, CHROME, "metal");
  }
  // A RAIL ON WHEELS, along local z
  function rack(k, P, len) {
    cy(k, P, 0, RAIL_Y, 0, 0.0125, len, CHROME, "metal", Math.PI / 2);
    for (const e of [-1, 1]) {
      cy(k, P, 0, (RAIL_Y + 0.1) / 2, e * len / 2, 0.0125, RAIL_Y - 0.1, CHROME, "metal");
      cy(k, P, 0, 0.1, e * len / 2, 0.0125, 0.5, CHROME, "metal", 0, 0, Math.PI / 2);
      for (const f of [-1, 1]) cy(k, P, f * 0.24, 0.036, e * len / 2, 0.036, 0.02, 0x1b1c1f, "gloss", 0, 0, Math.PI / 2, null, 12);
    }
    cy(k, P, 0, 0.1, 0, 0.0125, len, CHROME, "metal", Math.PI / 2);
  }
  // the table the folded stacks lie on
  const TABLE_Y = 0.78;
  function table(k, P, w, d) {
    bx(k, P, 0, TABLE_Y - 0.02, 0, w, 0.04, d, FIN.oak, "gloss");
    bx(k, P, 0, TABLE_Y - 0.075, 0, w - 0.1, 0.07, d - 0.1, FIN.clad);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(k, P, sx * (w / 2 - 0.05), (TABLE_Y - 0.04) / 2, sz * (d / 2 - 0.05), 0.05, TABLE_Y - 0.04, 0.05, FIN.clad, "gloss");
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
    const itemSlot = function (it, x, y, z, extra) {
      const sp = CBZ.cityComposableSpec(it.visualId);
      return Object.assign({ kind: "item", store: S, name: it.name, visualId: it.visualId, label: it.label,
        drip: (sp && sp.drip) || it.drip || 0, x: x, y: y, ay: y, ar: 0.18, z: z, reach: RACK_REACH, dot: RACK_DOT }, extra || null);
    };

    // ---- WHAT HANGS, AND WHAT LIES FOLDED -------------------------------------
    const HC = CBZ.hungClothes, rail = S.rail = HC.rail(), wallFace = halfTan - wt - 0.022;      // (the fit-out's lining is on the wall)
    const hung = wall.filter(function (it) { const k = HC.kindOf(it.visualId); return k && k !== "tie"; });
    if (tux) hung.push(Object.assign({}, tux, { label: tuxLabel(tux) }));
    const ties = wall.filter(function (it) { return HC.kindOf(it.visualId) === "tie"; });
    const folds = hung.filter(function (it) { const sp = CBZ.cityComposableSpec(it.visualId); return sp.painted ? /hoodie|tee|track|varsity/.test(sp.painted) : sp.slot === "shirt" || sp.slot === "legs"; });
    const jit = function (i, a) { return (h01(cs.cx + i * 1.7, cs.cz - i, "hang") - 0.5) * a; };
    let nth = 0;
    const put1 = function (it, lat, depth, y, ry, o) { const p = L2(lat, depth); return rail.add(it.visualId, xf(p.x, FF + y, p.z, ry + jit(nth++, 0.1)).premultiply(kit.F), o); };
    // one garment's own stretch of a rail that runs into the room: three or four of a size, looking at the door
    const onRail = function (list, lat, d0, d1) {
      if (!list.length) return;
      const PITCH = PHONE ? 0.15 : 0.115, room = Math.floor((d1 - d0 - 0.16) / PITCH), each = Math.max(1, Math.min(4, Math.floor(room / list.length)));
      const n = each * list.length, step = Math.min(0.15, (d1 - d0 - 0.16) / Math.max(1, n)), gap = list.length > 1 ? Math.min(0.09, ((d1 - d0 - 0.16) - n * step) / (list.length - 1)) : 0;
      let d = d0 + 0.1;
      for (const it of list) {
        const H = []; const from = d; for (let c = 0; c < each; c++) { const h = put1(it, lat, d, RAIL_Y, 0, { low: c > 0 }); if (h) H.push(h); d += step; }
        const w = at(lat, (from + d - step) / 2); S.slots.push(itemSlot(it, w.x, FF + RAIL_Y - 0.42, w.z, { hung: H })); d += gap;
      }
    };
    const back = 2 * halfIn - wt;                           // back wall inner face (depth)
    const bx0 = num(b.ox, cs.cx), bz0 = num(b.oz, cs.cz);
    const clearAt = function (lat, depth, pad) {
      if (typeof b.clearFloorPoint !== "function") return true;
      const w = at(lat, depth);
      return !!b.clearFloorPoint(w.x - bx0, w.z - bz0, pad);
    };

    // ---- THE WARDROBES ------------------------------------------------------
    // Down both side walls, between their windows and clear of a stair; a town shop's front corners
    // keep the plant and the bin, and the back wall keeps clear, where the fitting corner and the cash wrap have their room.
    const w0 = Math.max(S.island ? 0.62 : 1.4, walk + 0.2), w1 = Math.max(w0 + 1.3, 2 * halfIn - 2.95), bays = [];
    for (const sgn of [-1, 1]) {
      const cuts = [];
      for (const w of b.windows || []) {
        if (!w || w.y == null || w.y > FF + 2.6) continue;
        const lx = w.x - cs.cx, lz = w.z - cs.cz; if (Math.abs(lx * tx + lz * tz - sgn * halfTan) > 0.9) continue;
        const d = lx * inx + lz * inz + halfIn, h = Math.max(w.hw || 0, w.hd || 0) + 0.16; cuts.push([d - h, d + h]);
      }
      cuts.sort(function (a, c) { return a[0] - c[0]; }); cuts.push([w1, w1]);
      let from = w0;
      for (const c of cuts) {
        const to = Math.min(c[0], w1), len = to - from;
        if (len >= 0.95) {
          const n = Math.max(1, Math.round(len / 2.05)), w = Math.min(2.5, len / n);
          for (let i = 0; i < n; i++) { const mid = from + (len - n * w) / 2 + (i + 0.5) * w; if ([-0.4, 0, 0.4].every(function (q) { return clearAt(sgn * (wallFace - 0.45), mid + q * w, 0.1); })) bays.push({ sgn: sgn, mid: mid, w: w }); }
        }
        from = Math.max(from, c[1]);
      }
    }
    // the deepest one on the longer side has shelves
    let shelf = null; if (bays.length > 1 && (folds.length || ties.length)) { shelf = bays.reduce(function (a, q) { return !a || q.w > 1.2 && q.mid > a.mid ? q : a; }, null); bays.splice(bays.indexOf(shelf), 1); }

    // ---- THE RAILS ON WHEELS --------------------------------------------------
    const C = b.counter || KIT.counterOf(S.lot), RL = 1.6, spots = [];
    const inWay = function (lat, d) {
      if (!C) return false; const lx = C.x - cs.cx, lz = C.z - cs.cz, cl = lx * tx + lz * tz, cd = lx * inx + lz * inz + halfIn, side = Math.abs(num(C.tx, tx) * tx + num(C.tz, tz) * tz) > 0.5, L = Math.max(C.w, C.d) / 2, D = Math.min(C.w, C.d) / 2;
      return Math.abs(lat - cl) < (side ? L : D) + 0.5 && Math.abs(d - cd) < (side ? D : L) + RL / 2 + 1.25;
    };
    if (halfTan >= 3.2) {
      const lats = []; if (halfTan < 4.4) lats.push(0); else for (let l = 2.3; l + 0.27 + 0.95 <= wallFace - DEEP; l += 2.7) lats.push(-l, l);
      for (const l of lats) for (let d = Math.max(lats.length > 1 ? 4.35 : 3.5, walk + 1.4) + RL / 2; d + RL / 2 <= 2 * halfIn - 4.1; d += RL + 1) if (!inWay(l, d) && clearAt(l, d, 0.3)) spots.push({ lat: l, mid: d, w: RL });
    }
    const racks = spots.slice(0, Math.max(Math.min(2, spots.length), Math.min(spots.length, Math.round((hung.length - bays.length * 4.5) / 4))));

    // every garment its place: the wardrobes from the door inwards, then the rails (a small stock hangs in two places)
    const units = bays.concat(racks), stock = hung.slice(); for (let i = 0; stock.length < units.length * 3 && hung.length; i++) stock.push(hung[i % hung.length]);
    const room = units.map(function (u) { return u.sgn ? u.w : u.w * 0.9; }), all = room.reduce(function (a, c) { return a + c; }, 0) || 1;
    let given = 0, sofar = 0, runs = 0;
    yield; FIN = fin;
    for (let u = 0; u < units.length; u++) {
      const U = units[u]; sofar += room[u]; const upto = u === units.length - 1 ? stock.length : Math.round(stock.length * sofar / all), mine = stock.slice(given, Math.min(upto, given + 14)); given = upto;
      if (U.sgn) {
        const sgn = U.sgn, face = -sgn, p = L2(sgn * wallFace, U.mid), P = xf(p.x, FF, p.z, faceYaw(face, 0)), RZ = 0.31, lat = sgn * (wallFace - RZ), d0 = U.mid - U.w / 2 + 0.03, d1 = U.mid + U.w / 2 - 0.03;
        wardrobe(kit, P, U.w, !mine.some(function (it) { return /dress|trousers/.test(HC.kindOf(it.visualId)); })); col(sgn * (wallFace - DEEP), sgn * wallFace, U.mid - U.w / 2, U.mid + U.w / 2, 2.2);
        // (his +x along the wall: into the room's depth on one side, to the door on the other)
        const dir = face > 0 ? 1 : -1, seg = function (a, c) { const x0 = (a - U.mid) * dir, x1 = (c - U.mid) * dir; wallRail(kit, P, Math.min(x0, x1), Math.max(x0, x1), RZ); runs++; };
        let out = null; if (U.w >= 1.35) { const i = mine.findIndex(function (it) { return HC.kindOf(it.visualId) !== "trousers"; }); if (i >= 0) out = mine.splice(i, 1)[0]; }
        if (out) {
          const mid = U.w >= 1.75 && mine.length > 1 ? U.mid : d0 + 0.33, H = [];
          wallArm(kit, P, (mid - U.mid) * dir, 0.46);
          for (let c = 0; c < (PHONE ? 2 : 3); c++) { const h = put1(out, sgn * (wallFace - 0.44 + c * 0.13), mid, RAIL_Y, faceYaw(face, 0), { low: c > 0 }); if (h) H.push(h); }
          const w = at(sgn * (wallFace - 0.44), mid); S.slots.push(itemSlot(out, w.x, FF + RAIL_Y - 0.42, w.z, { hung: H }));
          const half = Math.ceil(mine.length / 2);
          if (mid === U.mid) { seg(d0, mid - 0.32); onRail(mine.slice(0, half), lat, d0, mid - 0.32); seg(mid + 0.32, d1); onRail(mine.slice(half), lat, mid + 0.32, d1); }
          else { seg(mid + 0.32, d1); onRail(mine, lat, mid + 0.32, d1); }
        } else { seg(d0, d1); onRail(mine, lat, d0, d1); }
      } else {
        const p = L2(U.lat, U.mid); rack(kit, xf(p.x, FF, p.z, 0), U.w); runs++;
        col(U.lat - 0.26, U.lat + 0.26, U.mid - U.w / 2 - 0.05, U.mid + U.w / 2 + 0.05, 1.75);
        onRail(mine, U.lat, U.mid - U.w / 2, U.mid + U.w / 2);
      }
      yield; FIN = fin;
    }
    S._runs = runs; S._gondola = racks.length > 0;
    // a pile of one shirt, `n` of them; a row of ties: on a shelf or a table, its front to `ry`
    const pile = function (it, lat, depth, y, ry, n) { const H = []; for (let i = n - 1; i >= 0; i--) { const h = put1(it, lat + jit(nth, 0.012), depth, y + i * 0.036, ry, { fold: true, low: i < n - 1 }); if (h) H.push(h); } const w = at(lat, depth); S.slots.push(itemSlot(it, w.x, FF + y + n * 0.036, w.z, { hung: H, ar: 0.14 })); };
    if (shelf) {
      const sgn = shelf.sgn, p = L2(sgn * wallFace, shelf.mid), P = xf(p.x, FF, p.z, faceYaw(-sgn, 0)), ry = faceYaw(-sgn, 0), lat = sgn * (wallFace - 0.3), W = shelf.w - 0.1;
      wardrobe(kit, P, shelf.w); col(sgn * (wallFace - DEEP), sgn * wallFace, shelf.mid - shelf.w / 2, shelf.mid + shelf.w / 2, 2.2);
      const n = Math.max(1, Math.floor(W / 0.33)); let f = 0;
      for (const y of [0.84, 1.2, 0.48, 1.56]) {
        bx(kit, P, 0, y - 0.0125, 0.27, shelf.w - 0.05, 0.025, 0.5, FIN.oak, "gloss");
        if (y === 0.84 && ties.length) { const m = Math.min(ties.length, Math.floor(W / 0.12)); for (let i = 0; i < m; i++) pile(ties[i], lat, shelf.mid + (i - (m - 1) / 2) * Math.min(0.19, W / m), y, ry, 1); continue; }
        for (let i = 0; i < n && folds.length; i++) pile(folds[f++ % folds.length], lat, shelf.mid + (i - (n - 1) / 2) * (W / n), y, ry, 3 + Math.round(h01(cs.cx + f, cs.cz, "pile") * 2));
        yield; FIN = fin;
      }
    }

    // ---- THE ENTRANCE HEROES ----------------------------------------------
    // Clustered to one side of the door (the lot's own coin) so no form ever
    // stands in the lane you walk in by.
    // (a town shop's street door is wherever its front has it: the side of it with the more room)
    const dLat = cs.doorLat || 0;
    const heroSide = Math.abs(dLat) > 0.4 ? (dLat > 0 ? -1 : 1) : cs.heroSide || (h01(cs.cx, cs.cz, "heroes") < 0.5 ? -1 : 1), span = halfTan - heroSide * dLat;
    for (let i = 0; i < forms.length; i++) {
      const it = forms[i];
      // A narrow frontage gets a second row instead of stacked bodies.
      const across = Math.max(1, Math.min(3, 1 + Math.floor((span - 2.45) / 0.82)));
      const lat = dLat + heroSide * Math.min(span - 1.4, 1.4 + (i % across) * Math.min(1.1, (span - 2.45) / Math.max(1, across - 1)));
      const depth = Math.max(2.15, walk + 0.5) + Math.floor(i / across) * 1.1 + (i % 2) * 0.22;
      const p = L2(lat, depth), seed = h01(cs.cx + i, cs.cz, "form");
      const FP = xf(p.x, FF, p.z, (seed - 0.5) * 0.6);
      if (!dressedForm(S, group, kit.F, FP, it.visualId, darkForms, seed)) continue;
      formPlate(kit, FP);
      const w = at(lat, depth);
      col(lat - 0.2, lat + 0.2, depth - 0.2, depth + 0.2, 1.8);
      S.slots.push(itemSlot(it, w.x, FF + 1.2, w.z, { mannequin: true }));
      yield; FIN = fin;
    }
    S._forms = forms.length;

    // ---- THE FOLDED TABLE (the other side of the door lane) -----------------
    const tLat = dLat - heroSide * 1.9, tDepth = Math.max(2.7, walk + 0.9), TW = 1.4, TD = 0.8;
    const lying = folds.length ? folds : ties;
    if (lying.length && wallFace - DEEP - (Math.abs(tLat) + TW / 2) >= 0.8 && 2 * halfIn > 7) {
      const p = L2(tLat, tDepth), n = 4;
      table(kit, xf(p.x, FF, p.z, 0), TW, TD);
      for (let i = 0; i < n * 2; i++) {
        const near = i < n, lat = tLat + (i % n - (n - 1) / 2) * (TW / n), dep = tDepth + (near ? -0.19 : 0.19);
        // (a tailor's: his ties in front, the shirts they go with behind)
        if (near && S.tailor && ties.length) { for (const e of [-0.075, 0.075]) pile(ties[(i * 2 + (e > 0 ? 1 : 0)) % ties.length], lat + e, dep, TABLE_Y, 0, 1); }
        else pile(lying[(i + (near ? 0 : 1)) % lying.length], lat, dep, TABLE_Y, 0, near ? 3 : 5);
      }
      col(tLat - TW / 2, tLat + TW / 2, tDepth - TD / 2, tDepth + TD / 2, 0.8);
      yield; FIN = fin;
    }

    // ---- THE CASH WRAP ------------------------------------------------------
    // Where you PAY: the till slot stands on the customer side of it.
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
    const made = yield* kit.buildSteps(group);
    if (CBZ.deviceClass === "phone" && KIT.coarse) {
      S.coarse = []; S.plain = false;
      for (const m of made) { const f = yield* KIT.coarse(m, 0.045); if (f) { f.visible = false; group.add(f); S.coarse.push({ near: m, far: f }); } }
    }
    yield* rail.buildSteps(group); FIN = fin;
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
    let nWin = 0;
    // (an island shop's front walk runs along that glass: no window risers there)
    if (wlooks.length && !walk) {
      for (let i = 0; i < wlooks.length; i++) {
        const s = i === 0 ? -1 : 1, off = Math.min(2.1, halfTan - 1.1 - s * dLat), lat = dLat + s * off, depth = wt + 0.75;
        if (off < 1.3) continue;                                                    // (the door is there)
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
    if (S.rail) { S.rail.dispose(); S.rail = null; } S.out = null;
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
        h.gone = true;
        if (CBZ.cityGrantItem) CBZ.cityGrantItem(h.visualId);
        if (CBZ.cityWear) CBZ.cityWear(h.visualId);
      },
      onSteal: function () {
        h.gone = true;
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
    const h = itemOf(S, slot); S.ledger.hold(h); offRack(S, slot, h);
    if (CBZ.sfx) CBZ.sfx("pickup");
  }
  /* OFF ITS HANGER: the front one of its size (a form keeps its own on: one comes off the rail), and the next is in front.
     Put down, dropped or not paid for in the end, it hangs there again. */
  function offRack(S, slot, h) {
    const from = slot.hung ? slot : S.slots.find(function (s) { return s.hung && s.visualId === slot.visualId; }), i = from ? from.hung.findIndex(function (q) { return q.on; }) : -1; if (i < 0 || !S.rail) return;
    const q = from.hung[i], next = from.hung[i + 1]; if (next) next.low = false; S.rail.show(q, false); (S.out || (S.out = [])).push({ h: h, q: q, next: next });
  }
  function backOnRack(S) {
    for (let i = S.out.length - 1; i >= 0; i--) { const o = S.out[i]; if (HELD.items.indexOf(o.h) >= 0) continue; S.out.splice(i, 1); if (!o.h.gone && S.rail) { if (o.next) o.next.low = true; S.rail.show(o.q, true); } }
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
  const _list = [], there = function (q) { return q.on; };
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
          for (const s of S.slots) if (!s.hung || holding(s.visualId) || s.hung.some(there)) _list.push(s);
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
    // (a town's are townStores' below, by their trade: the first of them in the list was taken for the city's outfitter, a tailor or a hatter as it fell)
    const lots = arena.lots || [], lot = lots.find(function (L) { return L && !L.town && L.building && L.building.shop && L.building.shop.kind === "clothing"; }) || null;
    if (!lot && lots.length) { S.noLotArena = arena; return false; }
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
    const door = (b.shopPlan && b.shopPlan.kind === "clothing") ? { nx: b.shopPlan.inx, nz: b.shopPlan.inz } : lot.town && b.localDoor || b.door || { nx: 1, nz: 0 };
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
      S.cs.cx = c.x; S.cs.cz = c.z; S.cs.doorLat = RP.doorU - (RP.ua + RP.ub) / 2; S.cs.halfIn = hIn; S.cs.halfTan = hTan; S.cs.wt = RP.wt;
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
  /* WHICH OF A TOWN'S CLOTHES SHOPS THIS IS: every one that sells clothes (a hatter's, a bootmaker's, an oilskin shop's goods lie
     on shelves: city/trades.js `shelved`). One too narrow for the room plan, or with a stair in it, is the whole of its shell: a
     tailor over four storeys sold his suits folded on a grocer's gondolas. */
  CBZ.clothingWalkIn = function (lot) {
    const b = lot && lot.building; if (!b || !b.shop || b.shop.kind !== "clothing") return false;
    if (b.shopPlan) return true;
    const T = CBZ.shopTrade ? CBZ.shopTrade(lot) : null; return !(T && T.shelved) && !!b.localDoor;
  };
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
      if (!b || !b.shop || !CBZ.clothingWalkIn(L) || !b.group || !b.group.parent || isHostDown(L, b)) continue;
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
      if (!S.dressed && far && !over && CBZ.storeFixtureKit && CBZ.hungClothes && CBZ.cityComposableSpec && econ()) dress(S);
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
      if (see && S.rail && E) { S.lookT = (S.lookT || 0) - dt; if (S.lookT <= 0) { S.lookT = 0.12; S.rail.look(E); } }
      if (S.out && S.out.length) backOnRack(S);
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
