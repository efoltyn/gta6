/* ============================================================
   city/pawnshop.js — THE PAWN SHOP: other people's things, for sale, and
   a man who buys yours.

   Owner (2026-10-22): pawn shops are where you "buy things or sell things
   you've stolen". So the shop is its goods:

   • THE SHELVES. Open steel-and-oak bays on the back wall stocked with what
     people actually pawn: a flat TV on its stand, a guitar amp, a drill, a
     toolbox, laptops, phones, a camera, a console, a boombox, speakers; an
     electric and an acoustic guitar hung by their headstocks. Each is a real
     model and a real item (city/economy.js). [Take] it (CBZ.verbs.pickup),
     the broker rings up what you are holding at the counter ([Buy]), [Put
     back] returns it, and walking out with it is stealing it — he shouts,
     it is reported, it is hot, and he has a shotgun under the counter
     (city/shopfloor.js's till).
   • THE SHOWCASE on the counter's sell end: watches, a chain, a ring, a
     phone, laid on velvet. Same [Take].
   • THE GUN CASE past the counter's end: two handguns under glass, taken and
     paid for like the gun store's.
   • THE SELL END. [Sell <thing>] sets what you carry (watches, jewellery,
     phones, the shelf goods, a gun) on his counter with your hand; he names
     his number ("I'll give you $X"), less than half that for hot goods he
     knows about (stolen on this island, stolen lately, or you are wanted).
     [Take $X] or [No deal] (it comes back to your hand).
   • THE LOAN END. The teller cage: [Pawn] an item for a collateral loan
     (~50% of its value, a ticket with a 4-minute term), [Redeem] it back for
     the principal and a 20% fee; let it lapse and it is forfeit.

   GANG CITY'S SHOP IS A ROOM (2026-12-05): on the gun shop's plan
   (CBZ.shopRoomPlan), the shelving on the room's rear partition instead of
   across the shell's street windows, the cage and the safe behind it
   (city/shopplans.js), the gun case against the side wall.

   ONE STORE PER SHOP: Gang City's (its lot's shell from city/buildings.js)
   and one per island pawn shop (CBZ.islandVenue "pawn": the ground floor
   cleared, a back room with the safe behind a partition, the shelving on the
   partition, the counter in front of it, a broker at his post).

   Built through the store fixture kit (city/gunstore.js); every $ comes from
   cityEcon. Public hooks: CBZ.cityPawnLive(lot), CBZ.cityPawnLoan(item),
   CBZ.cityPawnSell(name), CBZ.cityPawnRedeem(id), CBZ.cityPawnFenceQuote,
   CBZ.cityPawnState(), CBZ.pawnShops().
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.onUpdate) return;
  const THREE = window.THREE;
  const g = CBZ.game;

  const REACH = 3.0;         // you deal at the counter's arm-length
  const SHELF_REACH = 6.0;   // the shelves behind the counter, across it
  const LOOK_DOT = 0.66;     // act on the desk you're LOOKING at
  const RESTOCK = 300;       // seconds a sold shelf spot stays bare
  // Collateral-loan terms (research-grounded pawnbroking, tuned for the game):
  const LOAN_FRAC = 0.50;    // advance = 50% of the item's clean value (in the 40–60% band)
  const LOAN_TERM = 240;     // seconds the ticket runs before forfeiture (a real countdown you feel)
  const LOAN_FEE = 0.20;     // redemption fee = 20% of the principal (the broker's monthly cut)
  const SELL_LO = 0.40, SELL_HI = 0.55;   // outright-sale haircut band (LESS than jeweller retail)
  const RESALE = 0.85;       // his shelf price, of the item's value

  const STORES = [];
  let cityStore = null;
  const CITY = { arena: null, noLotArena: null };

  function econ() { return CBZ.cityEcon || null; }
  function SF() { return CBZ.shopFloor || null; }
  function fmt$(n) { n = Math.round(n || 0); return "$" + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function note(t, s) { if (CBZ.city && CBZ.city.note) CBZ.city.note(t, s); }
  function now() { return (CBZ.now || 0) / 1000; }   // CBZ.now is ms; tickets count in seconds
  function gunIdOf(name) { return (CBZ.cityGunIdOf && CBZ.cityGunIdOf(name)) || null; }

  /* ---- A STORE ----------------------------------------------------------
     d: { kind, lot, FY, C (counter: x, z, w, d, top, tx, tz), wall (the back
          wall's inner face at floor: x, z, yaw with +Z into the room),
          runMax (shelf run cap), bounds (the room, world AABB), root, clerk,
          where, inStore(x, z), nearDoor?, behind? } */
  function makeStore(d) {
    const S = {
      kind: d.kind, lot: d.lot, FY: d.FY, C: d.C, wall: d.wall, runMax: d.runMax, bounds: d.bounds, root: d.root, gunCaseAt: d.gunCaseAt || null, floorRuns: d.floorRuns || null,
      where: d.where, clerk: d.clerk, inStore: d.inStore, cols: [], group: null, goods: [], dressed: false, near: false, dead: false,
      sellDesk: null, loanDesk: null, offer: null, tillCand: null, panes: [],
      cx: (d.bounds.minX + d.bounds.maxX) / 2, cz: (d.bounds.minZ + d.bounds.maxZ) / 2,
    };
    S.till = SF() ? SF().till({ clerk: d.clerk, inStore: d.inStore, nearDoor: d.nearDoor, behind: d.behind, where: d.where }) : null;
    const K = CBZ.storeFixtureKit;
    const C = S.C, L = Math.max(C.w, C.d), CD = Math.min(C.w, C.d);
    const yawC = K ? K.yawOf(C.tx, C.tz) : Math.atan2(-C.tz, C.tx);
    const onFloor = function (lx, lz) { const c = Math.cos(yawC), s = Math.sin(yawC); return { x: C.x + lx * c + lz * s, z: C.z - lx * s + lz * c }; };
    const sellX = -L * 0.26, loanX = L * 0.27;
    const sp = onFloor(sellX, 1.0), lp = onFloor(loanX, 1.0), tp = onFloor(0, CD / 2 + 0.5);
    const cy = (C.top != null ? C.top : (S.FY || 0) + 1.0) + 0.08;
    S.sellDesk = { mode: "sell", store: S, x: sp.x, y: cy, ay: cy, ar: 0.16, z: sp.z };
    S.loanDesk = { mode: "loan", store: S, x: lp.x, y: cy, ay: cy, ar: 0.16, z: lp.z };
    S.tillCand = { till: true, store: S, x: tp.x, y: cy, ay: cy, ar: 0.16, z: tp.z };
    S.onFloor = onFloor; S.yawC = yawC; S.L = L; S.CD = CD; S.sellX = sellX; S.loanX = loanX;
    STORES.push(S);
    return S;
  }
  function disposeStore(S) {
    if (!S || S.dead) return;
    if (S.making) S.making.drop();
    S.dead = true;
    if (S.offer) cancelOffer(S, true);
    if (S.till) S.till.dropAll();
    const i = STORES.indexOf(S); if (i >= 0) STORES.splice(i, 1);
    if (S.group) { if (S.group.parent) S.group.parent.remove(S.group); if (SF()) SF().disposeTree(S.group); }
    if (SF()) SF().dropCols(S.cols);
    if (S.clerk && S.clerk.dispose) S.clerk.dispose();
    // the loan window's glass is city glass: it goes back with the store
    if (S.panes.length && CBZ.cityGlassRelease) CBZ.cityGlassRelease(S.panes);
    S.group = S.shelf = S.afar = null; S.plain = false; S.goods = []; S.panes = [];
  }
  // a frame-aligned rect (frame origin, yaw, local half sizes) as a world AABB
  function solidLocal(S, k, lx, lz, hw, hd, y0, y1) {
    const a = k.world(lx - hw, lz - hd), b = k.world(lx + hw, lz + hd);
    const c = { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z), y0: y0, y1: y1 };
    SF().wall(S, c);
  }

  /* ---- THE ROOM ---------------------------------------------------------
     (de-slop pass 2026-09-27, kept) the counter dressed in scuffed oak
     laminate over a kick plinth, a brass trim line, a dark worktop; the
     SELL end's countertop showcase; the LOAN end's teller cage (steel posts
     from the worktop to 2.3 m, bars, a glazed back, a speak-through grille,
     a stainless deal tray, the till behind it); the back wall's shelving
     bays and their goods, the guitars at the two ends, an orange neon dollar
     sign on a black board above the run (a lit sign, no invented words). */
  function* buildDisplays(S) {
    const K = CBZ.storeFixtureKit;
    if (!K) return;
    const group = new THREE.Group();
    group.name = "pawn-shop"; group.visible = false;
    S.group = group;
    (S.root || CBZ.scene).add(group);
    const FY = S.FY, C = S.C, L = S.L, CD = S.CD, sellX = S.sellX, loanX = S.loanX;
    const R = K.rng(Math.round(S.cx * 17) ^ Math.round(S.cz * 29));

    // ---- the counter ----
    const k = K.create().frame(C.x, 0, C.z, S.yawC);
    const top = K.dressCounter(k, L, CD, C.top, FY, { clad: 0x6b5238, trim: 0xb8953e, work: 0x24211e, kick: 0x141210 });
    if (S.kind === "island") solidLocal(S, k, 0, 0, L / 2 + 0.04, CD / 2 + 0.06, FY, C.top + 0.05);
    S.top = top;

    // ---- SELL end: the showcase of pawned jewellery, every piece for sale ----
    const cLen = Math.min(1.5, Math.max(0.9, L * 0.4)), cWid = Math.min(0.56, CD - 0.1);
    const deck = K.showcase(k, sellX, top, cLen, cWid, { felt: 0x121114, frame: 0xc4c8cc });
    const BLK = 0x1a1a1c;
    k.box(sellX - cLen * 0.28, deck + 0.008, -0.04, 0.3, 0.016, 0.2, BLK);                  // the watch tray
    k.box(sellX + cLen * 0.05, deck + 0.012, -0.04, 0.24, 0.024, 0.16, BLK);                // the ring tray
    const CASE_GOODS = [["Omega", sellX - cLen * 0.36, deck + 0.017, -0.04], ["Rolex", sellX - cLen * 0.2, deck + 0.017, -0.04],
      ["Diamond Ring", sellX + cLen * 0.05, deck + 0.025, -0.06], ["Gold Chain", sellX + cLen * 0.3, deck + 0.002, 0.0],
      ["Phone", sellX - cLen * 0.05, deck, 0.13]];
    for (const cg of CASE_GOODS) { caseGood(S, group, k, cg[0], cg[1], cg[2], cg[3]); yield; }

    // ---- LOAN end: the teller cage ----
    const TW = Math.min(1.3, L * 0.42), TOP = FY + 2.3, STEEL = 0x3b4048;
    const lr = top + 0.16, zc = -0.04;
    for (const sx of [-1, 1]) k.box(loanX + sx * TW / 2, (top + TOP) / 2, zc, 0.05, TOP - top, 0.05, STEEL, "metal");
    k.box(loanX, lr, zc, TW, 0.04, 0.06, STEEL, "metal");                                   // lower rail over the deal slot
    k.box(loanX, TOP - 0.03, zc, TW + 0.05, 0.06, 0.06, STEEL, "metal");                    // top rail
    const bars = Math.max(5, Math.round(TW / 0.11));
    for (let i = 1; i < bars; i++) k.cyl(loanX - TW / 2 + (TW * i) / bars, (lr + TOP - 0.06) / 2, zc + 0.012, 0.009, 0.009, TOP - 0.06 - lr, STEEL, "metal", 0, 0, 0, 8);
    if (CBZ.addBreakableGlass && S.kind === "city") {
      const cy = (lr + TOP - 0.06) / 2, ch = TOP - 0.06 - lr - 0.02;
      const ca = Math.cos(S.yawC), sa = Math.sin(S.yawC);
      const wx = C.x + loanX * ca + (zc - 0.022) * sa;
      const wz = C.z - loanX * sa + (zc - 0.022) * ca;
      const recs = CBZ.addBreakableGlass(group, {
        world: true, x: wx, y: cy, z: wz,
        w: TW - 0.05, h: ch, d: 0.03, yaw: S.yawC, solid: false, view: true,
      });
      if (recs) for (const r of recs) S.panes.push(r);
    } else {
      k.box(loanX, (lr + TOP - 0.06) / 2, zc - 0.022, TW - 0.05, TOP - 0.06 - lr - 0.02, 0.01, 0, "glass");
    }
    k.cyl(loanX, FY + 1.52, zc + 0.024, 0.05, 0.05, 0.012, 0xa7abb0, "metal", Math.PI / 2, 0, 0, 20);   // speak-through grille
    k.cyl(loanX, FY + 1.52, zc + 0.026, 0.042, 0.042, 0.012, 0x2a2d31, "metal", Math.PI / 2, 0, 0, 20);
    k.box(loanX, top + 0.006, zc + 0.02, 0.34, 0.012, 0.42, 0xc0c5ca, "metal");             // stainless deal tray
    for (const sx of [-1, 1]) k.box(loanX + sx * 0.165, top + 0.028, zc + 0.02, 0.01, 0.034, 0.42, 0xc0c5ca, "metal");
    K.till(k, loanX, top, CD);
    yield* k.buildSteps(group);

    // ---- the gun case, past the counter's sell end ----
    buildGunCase(S, group, K, R);
    yield;

    // ---- the back wall: shelving bays, guitars, the neon sign ----
    const W0 = S.wall;
    const wallK = K.create().frame(W0.x, 0, W0.z, W0.yaw);                // +Z points back into the room
    const shelfW = S.runMax;
    const bays = Math.max(1, Math.min(4, Math.floor((shelfW - 1.1) / 1.2)));
    const runW = bays * 1.2;
    yield* buildShelving(S, group, wallK, runW, bays, FY, R);
    hangGuitar(S, group, K, W0, -(runW / 2 + 0.34), FY, true);
    hangGuitar(S, group, K, W0, runW / 2 + 0.34, FY, false);
    buildNeon(wallK, 0, FY + 2.52);
    yield;
    yield* wallK.buildSteps(group);
    // the shelving is solid for walkers
    solidLocal(S, wallK, 0, 0.23, runW / 2, 0.23, FY - 0.1, FY + 2.1);
    // ---- racks on the shop floor, either side of the way to the counter
    if (S.floorRuns) for (const f of S.floorRuns) yield* floorRack(S, group, K, f, FY, R);
    if (S.kind === "city" && CBZ.interiorTrackFixture) CBZ.interiorTrackFixture("pawn-shop", S.lot.building, group);
  }

  /* ---- THE GOODS ---------------------------------------------------------
     A good is its own small group (it leaves the shelf in your hand) built
     by its own kit in the shelf's frame; a slot record carries what it is,
     what it costs and where it stands. */
  /* FROM ACROSS THE STREET, ON A PHONE: forty things on the shelves are eight hundred little meshes, each a draw. Past twenty
     metres, where a handle is half a pixel, each is the one mesh it is when it lies on the pavement (itemassets.js bakeGroup). */
  const FARGEO = new Map(), PHONE = CBZ.deviceClass === "phone";
  function shelf(S, group, name) {
    if (!S.shelf) { S.shelf = new THREE.Group(); S.shelf.name = "pawn-goods"; group.add(S.shelf); if (PHONE) { S.afar = new THREE.Group(); S.afar.name = "from afar"; S.afar.visible = false; group.add(S.afar); } }
    return S.shelf;
  }
  function afar(S, s) {
    if (!S.afar || !CBZ.itemAssetBakeGroup || !CBZ.itemAssetVCMat) return;
    let geo = FARGEO.get(s.name); if (geo === undefined) { try { geo = CBZ.itemAssetBakeGroup(s.model) || null; } catch (e) { geo = null; } FARGEO.set(s.name, geo); }
    if (!geo) return;
    const m = s.far = new THREE.Mesh(geo, geo.userData.paper ? geo.userData.paper() : CBZ.itemAssetVCMat()); s.model.updateMatrix(); m.matrixAutoUpdate = false; m.matrix.copy(s.model.matrix); m.matrixWorldNeedsUpdate = true; m.name = "from afar"; S.afar.add(m);
  }
  function lookFrom(S) {
    if (!S.afar) return;
    const plain = S.off > (S.plain ? 19 : 20); if (plain !== !!S.plain) { S.plain = plain; S.shelf.visible = !plain; S.afar.visible = plain; }
    if (plain) for (const s of S.goods) if (s.far) s.far.visible = !!s.model && s.model.visible && s.model.parent === S.shelf;
  }
  function addGood(S, group, name, model, wp, y, reach, price) {
    const e = econ(), it = e && e.ITEMS[name];
    if (!it || !model) return null;
    shelf(S, group, name).add(model);
    const s = { good: true, store: S, name: name, model: model, x: wp.x, y: y, ay: y, ar: 0.14, z: wp.z, reach: reach || SHELF_REACH, dot: 0.6,
                price: price || Math.max(1, Math.round((it.value || 0) * RESALE)), sold: false, held: false, restockT: 0,
                gun: !!it.gun };
    S.goods.push(s);
    afar(S, s);
    return s;
  }
  // A SHELF GOOD IS THE CATALOG'S OWN MODEL (city/itemassets.js): the amp on
  // the board is the amp in your bag and on the pavement where you drop it.
  // (This file used to build its own box-kit amp, TV, drill, toolbox,
  // boombox, speakers, camera and console beside the catalog's: two models
  // of one thing.) Stood on the board top, face to the room, a long thing
  // turned to lie along the board.
  function kitGood(S, group, frameK, name, x, y) {
    if (!CBZ.itemAsset) return null;
    const m = CBZ.itemAsset(name);
    if (!m) return null;
    const bb = new THREE.Box3().setFromObject(m), sz = bb.getSize(new THREE.Vector3());
    const turn = sz.z > DEPTH - 0.06 && sz.x < sz.z ? Math.PI / 2 : 0;
    const wp = frameK.world(x, DEPTH / 2 + 0.02);
    m.position.set(wp.x, y, wp.z);
    m.rotation.y = frameK.yaw + turn;
    m.name = "pawn-good";
    return addGood(S, group, name, m, wp, y + Math.min(0.3, sz.y / 2));
  }
  // a piece in the counter showcase (real item models, CBZ.itemAsset)
  function caseGood(S, group, k, name, lx, y, lz) {
    if (!CBZ.itemAsset) return;
    const m = CBZ.itemAsset(name);
    if (!m) return;
    const wp = k.world(lx, lz);
    m.position.set(wp.x, y, wp.z);
    m.rotation.y = k.yaw + (lx * 7 % 1) * 0.6;
    addGood(S, group, name, m, wp, y + 0.03, REACH + 0.4);
  }
  // the locked gun case: a cabinet with a glass top box, two handguns on felt
  function buildGunCase(S, group, K, R) {
    const C = S.C, L = S.L;
    const tx = C.tx, tz = C.tz, cx = -C.tz, cz = C.tx;                 // tangent, toward the customer
    const B = S.bounds;
    // past whichever end of the counter has the room (the + end on an island:
    // the - end is the way round to the back room)
    const rp = latRoomOf(B, C.x, C.z, tx, tz, 1), rm = latRoomOf(B, C.x, C.z, tx, tz, -1);
    const sgn = rp >= rm - 0.05 ? 1 : -1, room = Math.max(rp, rm);
    const lat = L / 2 + 0.7;
    const AT = S.gunCaseAt;                              // (a planned shop says where it stands)
    if (!AT && room < lat + 0.55) return;
    const x = AT ? AT.x : C.x + tx * sgn * lat + cx * 0.1, z = AT ? AT.z : C.z + tz * sgn * lat + cz * 0.1;
    const k = K.create().frame(x, 0, z, AT ? AT.yaw : S.yawC);
    const FY = S.FY, LEN = 0.9, WID = 0.56, TOPY = FY + 0.86;
    k.box(0, FY + 0.05, 0, LEN - 0.06, 0.1, WID - 0.06, 0x111214);
    k.box(0, FY + 0.1 + (TOPY - FY - 0.1) / 2, 0, LEN, TOPY - FY - 0.1, WID, 0x4a3a2a);
    k.box(0, TOPY - 0.08, WID / 2 + 0.003, LEN + 0.002, 0.012, 0.004, 0xb8953e, "metal");
    const deck = K.showcase(k, 0, TOPY - 0.02, LEN, WID, { felt: 0x1f2a33, h: 0.24 });
    k.build(group);
    solidLocal(S, k, 0, 0, LEN / 2, WID / 2, FY, TOPY + 0.26);
    const guns = ["Pistol", "Revolver"];
    guns.forEach(function (name, i) {
      if (!CBZ.buildActorWeapon) return;
      const e = econ(), it = e && e.ITEMS[name];
      if (!it) return;
      const raw = CBZ.buildActorWeapon(it.gun || name);
      if (!raw) return;
      raw.rotation.set(0, 0, 0); raw.position.set(0, 0, 0);
      raw.scale.setScalar((CBZ.weaponWorldScale && CBZ.weaponWorldScale(raw.userData.weaponId || name)) || 0.95);
      const holder = K.seat(raw, function (turn, m) { m.rotation.set(0, 0, Math.PI / 2); turn.rotation.y = -Math.PI / 2 + 0.3; });
      const lx = (i - 0.5) * 0.36;
      const wp = k.world(lx, -0.02);
      holder.position.set(wp.x, deck + 0.001, wp.z);
      holder.rotation.y = k.yaw;
      addGood(S, group, name, holder, wp, deck + 0.05, REACH, Math.round((e.buyPrice ? e.buyPrice(name) : it.value) * 0.8));
    });
  }
  function latRoomOf(B, x, z, tx, tz, sgn) {
    let best = 1e9;
    const dx = tx * sgn, dz = tz * sgn;
    if (dx > 1e-6) best = Math.min(best, (B.maxX - x) / dx);
    if (dx < -1e-6) best = Math.min(best, (B.minX - x) / dx);
    if (dz > 1e-6) best = Math.min(best, (B.maxZ - z) / dz);
    if (dz < -1e-6) best = Math.min(best, (B.minZ - z) / dz);
    return best;
  }

  // Open shelving: steel angle uprights, five oak boards with a white price
  // channel, an X brace at the back; each board stocked from a real pawn
  // inventory. Frame: +X along the wall, +Z out of the wall, y absolute.
  const DEPTH = 0.44;
  const BOARDS = [0.12, 0.58, 1.04, 1.5, 1.94];
  function* buildShelving(S, group, k, runW, bays, FY, R) {
    const STEEL = 0x5a6068, OAK = 0x8a6a44;
    for (let i = 0; i <= bays; i++) {
      const x = -runW / 2 + i * 1.2;
      for (const z of [0.02, DEPTH - 0.02]) k.box(x, FY + 1.05, z, 0.035, 2.1, 0.035, STEEL, "metal");
    }
    for (let i = 0; i < bays; i++) {
      const x0 = -runW / 2 + i * 1.2 + 0.6;
      k.box(x0, FY + 1.05, 0.012, 1.55, 0.012, 0.01, STEEL, "metal", 0, 0, Math.atan2(2.0, 1.2));   // X brace
      k.box(x0, FY + 1.05, 0.012, 1.55, 0.012, 0.01, STEEL, "metal", 0, 0, -Math.atan2(2.0, 1.2));
    }
    for (const y of BOARDS) {
      k.box(0, FY + y, DEPTH / 2, runW, 0.022, DEPTH, OAK);
      k.box(0, FY + y - 0.006, DEPTH + 0.004, runW, 0.034, 0.008, 0xefefe9);
    }
    // what's on the boards, bay by bay (tall things, the TV, only on the top
    // board and never under the neon sign in the middle of the run)
    const PLAN = [
      ["toolbox", "amp", "drill", "laptops", "tv"],
      ["amp", "boombox", "phones", "camera", "speakers"],
      ["toolbox", "speakers", "laptops", "console", "tv"],
      ["boombox", "drill", "phones", "console", "tv"],
    ];
    for (let i = 0; i < bays; i++) {
      const x0 = -runW / 2 + i * 1.2 + 0.6;
      const row = PLAN[i % PLAN.length];
      for (let j = 0; j < BOARDS.length; j++) {
        let what = row[j];
        if (what === "tv" && Math.abs(x0) < 0.55) what = "speakers";
        stockBoard(S, group, k, what, x0 + (R() - 0.5) * 0.1, FY + BOARDS[j] + 0.011, R);
        yield;
      }
    }
  }
  // A LOW RACK, both sides stocked (on a phone the side to the aisle): what the
  // town has pawned, where you can pick it up and look at it. The floor in
  // front of the counter was bare from wall to wall.
  function* floorRack(S, group, K, f, FY, R) {
    const LOW = [0.12, 0.56, 1.0], n = f.bays, W = n * 1.2;
    const ROWS = [["amp", "drill", "camera"], ["toolbox", "boombox", "phones"], ["speakers", "toolbox", "laptops"], ["boombox", "amp", "drill"]];
    for (let q = 0; q < (CBZ.deviceClass === "phone" ? 1 : 2); q++) {
      const k = K.create().frame(f.x, 0, f.z, K.yawOf(q ? -f.dx : f.dx, q ? -f.dz : f.dz));
      for (let i = 0; i <= n; i++) for (const z of [0.02, DEPTH - 0.02]) k.box(-W / 2 + i * 1.2, FY + 0.56, z, 0.035, 1.12, 0.035, 0x5a6068, "metal");
      for (const y of LOW) { k.box(0, FY + y, DEPTH / 2, W, 0.022, DEPTH, 0x8a6a44); k.box(0, FY + y - 0.006, DEPTH + 0.004, W, 0.034, 0.008, 0xefefe9); }
      if (!q) solidLocal(S, k, 0, 0, W / 2, DEPTH, FY - 0.1, FY + 1.15);
      for (let i = 0; i < n; i++) for (let j = 0; j < LOW.length; j++, yield) stockBoard(S, group, k, ROWS[(i + q * 2 + f.k) % ROWS.length][j], -W / 2 + i * 1.2 + 0.6 + (R() - 0.5) * 0.1, FY + LOW[j] + 0.011, R);
      yield* k.buildSteps(group);
    }
  }
  // one board's goods: the pickable ones each in their own group, the boxed
  // stock merged into the shelving
  function stockBoard(S, group, k, what, x, y, R) {
    switch (what) {
      case "tv": kitGood(S, group, k, "Flat TV", x, y); break;
      case "amp": kitGood(S, group, k, "Guitar Amp", x, y); break;
      case "drill": kitGood(S, group, k, "Power Drill", x - 0.2, y); kitGood(S, group, k, "Power Drill", x + 0.2, y); break;
      case "toolbox": kitGood(S, group, k, "Toolbox", x, y); break;
      case "boombox": kitGood(S, group, k, "Boombox", x, y); break;
      case "speakers": kitGood(S, group, k, "Speakers", x, y); break;
      case "camera": kitGood(S, group, k, "Camera", x - 0.2, y); kitGood(S, group, k, "Game Console", x + 0.16, y); break;
      case "console": kitGood(S, group, k, "Game Console", x, y); break;
      case "laptops": laptops(S, group, k, x, y); break;
      case "phones": phones(S, group, k, x, y); break;
      default: break;                                   // a bare stretch of board
    }
  }

  function laptops(S, group, k, x, y) {
    if (!CBZ.itemAsset) return;
    [[-0.2, 0], [0.2, -0.2]].forEach(function (a) {          // (screens to the room)
      const m = CBZ.itemAsset("Laptop");
      if (!m) return;
      const wp = k.world(x + a[0], 0.22);
      m.position.set(wp.x, y, wp.z);
      m.rotation.y = k.yaw + a[1];
      addGood(S, group, "Laptop", m, wp, y + 0.06);
    });
  }
  function phones(S, group, k, x, y) {
    // three phones propped on a little acrylic stand
    k.box(x, y + 0.004, 0.24, 0.5, 0.008, 0.12, 0xdfe8ec, "glass");
    if (!CBZ.itemAsset) return;
    for (let i = 0; i < 3; i++) {
      k.box(x - 0.16 + i * 0.16, y + 0.02, 0.3, 0.07, 0.03, 0.01, 0xdfe8ec, "glass");
      const m = CBZ.itemAsset("Phone");
      if (!m) continue;
      const wp = k.world(x - 0.16 + i * 0.16, 0.26);
      m.position.set(wp.x, y + 0.06, wp.z);
      m.rotation.set(-1.15, k.yaw, 0, "YXZ");
      addGood(S, group, "Phone", m, wp, y + 0.08);
    }
  }
  // A guitar hung on the wall by its headstock from a wall yoke. The yoke
  // stays on the wall; the guitar is a good, and it is the catalog's guitar
  // (city/itemassets.js), the same one in your bag: authored lying on its
  // back, headstock to -Z, it is stood up by a quarter turn about X (the
  // headstock up, the top to the room) and hung with its headstock in the
  // yoke.
  function hangGuitar(S, group, K, W0, x, FY, acoustic) {
    const yoke = K.create().frame(W0.x, 0, W0.z, W0.yaw);
    const hookY = FY + 1.95, Z = 0.06;
    yoke.box(x, hookY, 0.01, 0.06, 0.08, 0.02, 0x2a2d31, "metal");
    yoke.cyl(x, hookY - 0.012, (Z + 0.012) / 2, 0.007, 0.007, Z + 0.012, 0x2a2d31, "metal", Math.PI / 2);
    for (const sx of [-1, 1]) yoke.cyl(x + sx * 0.034, hookY + 0.008, Z + 0.004, 0.006, 0.006, 0.04, 0x1b1b1d, "solid");
    yoke.build(group);
    if (!CBZ.itemAsset) return;
    const name = acoustic ? "Acoustic Guitar" : "Electric Guitar";
    const m = CBZ.itemAsset(name);
    if (!m) return;
    m.rotation.set(Math.PI / 2, W0.yaw, 0, "YXZ");
    const wp = yoke.world(x, 0.025);
    m.position.set(wp.x, 0, wp.z);
    m.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(m);
    m.position.y = hookY + 0.11 - bb.max.y;                  // the headstock in the yoke
    m.name = "pawn-good";
    addGood(S, group, name, m, yoke.world(x, 0.08), (bb.min.y + bb.max.y) / 2 + m.position.y);
  }

  // An orange neon dollar sign on a black backing board: two open loops and
  // a bar, bent glass tube, lit (a lit sign glows; nothing else here does).
  function buildNeon(k, x, y) {
    k.box(x, y, 0.012, 0.36, 0.4, 0.02, 0x0c0c0e, "gloss");
    const r = 0.06, t = 0.008, z = 0.04, NEON = 0xffa43a;
    k.torus(x, y + r, z, r, t, NEON, "glow", 0, 0, Math.PI * 0.2, Math.PI * 1.3, 24);
    k.torus(x, y - r, z, r, t, NEON, "glow", 0, 0, -Math.PI * 0.8, Math.PI * 1.3, 24);
    k.cyl(x, y, z, t, t, 0.32, NEON, "glow", 0, 0, 0, 8);
    for (const sy of [-1, 1]) k.cyl(x, y + sy * 0.172, 0.026, 0.006, 0.006, 0.03, 0x9aa0a6, "metal", Math.PI / 2, 0, 0, 8);
  }

  /* ---- TAKING A GOOD OFF THE SHELF ----------------------------------------
     In your hand (a gun) or your pocket (anything else) and on the till until
     the broker rings it up; put it back and it goes back where it stood. */
  function setSold(s, on) {
    s.sold = !!on;
    if (s.model) s.model.visible = !on;
    if (on) s.restockT = RESTOCK * (0.8 + Math.random() * 0.5);
  }
  function takeGood(s) {
    const S = s.store;
    if (!S || !S.till || s.sold || s.held || s._taking || !CBZ.player) return;
    s._taking = true;
    const done = function () {
      s._taking = false;
      if (S.dead || s.sold) return;
      s.held = true;
      if (s.model) s.model.visible = false;
      if (s.gun) {
        const id = gunIdOf(s.name);
        s.had = !!(id && CBZ.hasWeapon && CBZ.hasWeapon(id));
        if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon(s.name);
      }
      S.till.hold({ name: s.name, price: s.price, slot: s,
        onPay: function () { goodYours(s); setSold(s, true); },
        onSteal: function () { goodYours(s); setSold(s, true); },
        onReturn: function (silent) { goodBack(s, silent); } });
    };
    if (CBZ.verbs && CBZ.verbs.pickup && s.model) CBZ.verbs.pickup(CBZ.player, s.model, { pose: "grip", keep: !!s.gun, onTaken: done });
    else done();
  }
  function goodYours(s) {
    const e = econ();
    s.held = false;
    if (e) e.add(s.name, 1);
    if (s.gun && CBZ.cityAddAmmo) CBZ.cityAddAmmo(Math.max(2, ((e && e.ITEMS[s.name] && e.ITEMS[s.name].ammo) | 0)));
    if (CBZ.cityBlingPlayerDirty) CBZ.cityBlingPlayerDirty();
  }
  function goodBack(s, silent) {
    s.held = false;
    if (s.gun) { const id = gunIdOf(s.name); if (id && !s.had && CBZ.lockWeapon) CBZ.lockWeapon(id); }
    const show = function () { if (!s.sold && s.model) s.model.visible = true; };
    if (!silent && CBZ.verbs && CBZ.verbs.putDown && s.model && CBZ.player) CBZ.verbs.putDown(CBZ.player, s.model, null, { onPlaced: show });
    else show();
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  function returnGood(s) {
    const S = s.store, it = S && S.till ? S.till.holding(s) : null;
    if (!it) return;
    S.till.release(it);
    goodBack(s, false);
  }

  // ============================================================
  //  THE FENCE — what he pays for what you carry
  // ------------------------------------------------------------
  //  Valuables, worn pieces and jewellery, and guns: 40–55% of clean value
  //  (luxe pieces a touch fatter), nudged up by your fence rep, always under
  //  the jeweller's retail fence. Hot goods he knows about: under half that.
  // ============================================================
  function isWorn(name) { const e = econ(); return !!(e && e.isEquipped && e.isEquipped(name)); }
  function fenceable(it) { return !!it && (it.tag === "valuable" || it.tag === "wearable" || it.tag === "jewelry" || (it.tag === "weapon" && !!it.gun)); }
  function sellable(forLoan) {
    const e = econ(), inv = (g && g.cityInv) || {}, out = [];
    for (const k in inv) {
      const it = e && e.ITEMS[k]; if (!it || (inv[k] | 0) <= 0 || !fenceable(it)) continue;
      if (forLoan && it.tag === "weapon") continue;
      if (isWorn(k) && (inv[k] | 0) <= 1) continue;        // the one you are wearing is not for sale
      out.push({ name: k, n: inv[k] | 0, it });
    }
    out.sort((a, b) => fencePrice(b.name) - fencePrice(a.name));   // priciest first (walk the pile down)
    return out;
  }
  function fencePrice(name) {
    const e = econ(), it = e && e.ITEMS[name]; if (!it) return 0;
    let mul = it.tag === "valuable" ? SELL_HI : SELL_LO;
    if (it.tag === "weapon") mul = 0.35;                     // a used gun with no paper on it
    if (it.luxe) mul = it.tag === "jewelry" ? 0.72 : 0.62;                                  // a broker who moves seven figures takes a thinner cut
    const rep = (e.fenceBonus && e.fenceBonus()) || 0;        // your rep shaves the haircut (shared faucet)
    mul = Math.min(it.luxe ? (it.tag === "jewelry" ? .80 : .70) : .60, mul + rep);           // capped UNDER the jeweller's clean-ish payout
    const retail = it.tag === "jewelry" ? e.buyPrice(name) : it.value;
    return Math.max(1, Math.round(retail * mul));
  }

  // Sell spare clean pieces first, then the newest stolen unit. Both the
  // counter quote and the handoff use the provenance of that exact piece.
  function proceeds(name, n, where, each) {
    const have = econ().count(name), hot = CBZ.cityHotCount?.(name) || 0;
    const count = Math.min(n, Math.max(0, have - (isWorn(name) ? 1 : 0)));
    const used = Math.max(0, count - (have - hot));
    let total = (count - used) * each;
    for (let i = 0; i < used; i++) {
      const rec = g.cityHot[name][hot - 1 - i];
      total += CBZ.cityHotKnown(rec, where) ? Math.max(1, Math.round(each * CBZ.cityHotCut)) : each;
    }
    return { total, used, count };
  }
  CBZ.cityResaleQuote = proceeds;
  function sellUnits(name, n, where) {
    const e = econ();
    if (!e || !fenceable(e.ITEMS[name])) return 0;
    const q = proceeds(name, n, where, fencePrice(name));
    if (!q.count || !e.take(name, q.count)) return 0;
    if (q.used) CBZ.cityHotDrop(name, q.used);
    return q.total;
  }

  /* ---- ON HIS COUNTER ------------------------------------------------------
     [Sell X]: your hand sets it on the counter (CBZ.verbs.putDown), he names
     his number. [Take $] and the cash is yours; [No deal] and it comes back
     to your hand. Walk off and it comes back with you. */
  function counterModel(name) {
    const e = econ(), it = e && e.ITEMS[name];
    if (it && it.gun && CBZ.buildActorWeapon) {
      const m = CBZ.buildActorWeapon(it.gun);
      if (m) {
        m.rotation.set(0, 0, 0); m.position.set(0, 0, 0);
        m.scale.setScalar((CBZ.weaponWorldScale && CBZ.weaponWorldScale(m.userData.weaponId || name)) || 0.95);
        const K = CBZ.storeFixtureKit;
        return K ? K.seat(m, function (turn, mm) { mm.rotation.set(0, 0, Math.PI / 2); }) : m;
      }
    }
    return CBZ.itemAsset ? CBZ.itemAsset(name) : null;
  }
  function offerItem(S, name) {
    const e = econ();
    if (!e || S.offer || !S.till || !S.till.open()) return;
    const it = e.ITEMS[name];
    const before = e.count(name);
    if (!fenceable(it) || before <= (isWorn(name) ? 1 : 0)) return;
    const hotN = CBZ.cityHotCount ? CBZ.cityHotCount(name) : 0;
    const hot = hotN >= before;                               // every one you carry is stolen: this one is
    const rec = hot && CBZ.cityHotTake ? CBZ.cityHotTake(name) : null;
    if (!e.take(name, 1)) { if (rec) CBZ.cityHotPut(name, rec); return; }
    let unarmed = false;
    if (it && it.gun && e.count(name) <= 0) { const id = gunIdOf(name); if (id && CBZ.lockWeapon) { CBZ.lockWeapon(id); unarmed = id; } }
    const knows = !!(rec && CBZ.cityHotKnown(rec, S.where));
    const price = Math.max(1, Math.round(fencePrice(name) * (knows ? CBZ.cityHotCut : 1)));
    // the piece on his counter, in front of the sell end
    const m = counterModel(name);
    if (m) {
      const p = S.onFloor(S.sellX + 0.35, S.CD / 2 - 0.12);
      m.position.set(p.x, (S.top || S.C.top + 0.04) + 0.005, p.z);
      m.rotation.y = S.yawC;
      m.visible = false;
      (S.group || CBZ.scene).add(m);
    }
    S.offer = { name: name, price: price, knows: knows, rec: rec, model: m, unarmed: unarmed, t: 0 };
    const said = function () {
      if (m) m.visible = true;
      if (S.offer && S.clerk) S.clerk.say(knows ? "offerHot" : "offer", { vars: { price: fmt$(price) } });
    };
    if (m && CBZ.verbs && CBZ.verbs.putDown && CBZ.player) CBZ.verbs.putDown(CBZ.player, m, null, { onPlaced: said });
    else said();
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  function dropOfferModel(o) {
    if (o && o.model && o.model.parent) { o.model.parent.remove(o.model); if (SF()) SF().disposeTree(o.model); }
  }
  function acceptOffer(S) {
    const o = S.offer, e = econ();
    if (!o || !e || !CBZ.city || !S.till || !S.till.open()) return;
    S.offer = null;
    dropOfferModel(o);
    CBZ.city.addCash(o.price);
    if (e.bumpFenceRep) e.bumpFenceRep(1);
    CBZ.cityBlingPlayerDirty?.();
    CBZ.cityWorldCommit?.();
    if (CBZ.sfx) CBZ.sfx("coin");
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  // back in your hand (a refusal), or straight back in your pocket (walked off)
  function cancelOffer(S, silent) {
    const o = S.offer, e = econ();
    if (!o) return;
    S.offer = null;
    const back = function () {
      if (o.returned) return;
      o.returned = true;
      dropOfferModel(o);
      if (e) e.add(o.name, 1);
      if (o.rec && CBZ.cityHotPut) CBZ.cityHotPut(o.name, o.rec);
      if (o.unarmed && CBZ.unlockWeapon) CBZ.unlockWeapon(o.unarmed, { select: false });
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    };
    if (!silent && o.model && o.model.visible && CBZ.verbs && CBZ.verbs.pickup && CBZ.player) CBZ.verbs.pickup(CBZ.player, o.model, { onTaken: back });
    else back();
  }

  // ============================================================
  //  THE COLLATERAL LOAN — pawn an item, redeem or forfeit (contract [E])
  // ------------------------------------------------------------
  //  CBZ.cityPawnLoan(item): hold the item as collateral, disburse ~50% of its
  //  fence value to g.cash on the spot, write a ticket into g.cityPawnTickets.
  //  Redeem before expiry = repay principal + a 20% fee, get the item back.
  //  Lapse = forfeit (the broker keeps it; the spread is their profit).
  // ============================================================
  function tickets() { if (!Array.isArray(g.cityPawnTickets)) g.cityPawnTickets = []; return g.cityPawnTickets; }

  // ---- PERSIST the pawn tickets via the EXISTING save hook (the outfits.js
  //      _fitWrap pattern): g.cityPawnTickets rides into the same world ledger
  //      that worldstate.js writes to localStorage AND netpersist.js syncs to
  //      the server. pawnLoan() takes the collateral OUT of g.cityInv (which IS
  //      saved), so without persisting the TICKET a reload loses both the item
  //      and the way to get it back. Expiries are absolute (now()-based).
  //      STAMP BEFORE COMMIT: worldstate's commit() calls save() internally.
  function stampTickets() {
    const led = g.cityWorld;
    if (led && typeof led === "object") led.cityPawnTickets = (g.cityPawnTickets || []).map((t) => Object.assign({}, t));
  }
  // ONE-SHOT INSTALL (a module-local boolean: a flag on the top-of-chain
  // function vanished once another module wrapped above us, and the chain grew
  // every tick until a save overflowed the stack).
  let _ensurePawnSaveWraps_done = false;
  function ensurePawnSaveWraps() {
    if (_ensurePawnSaveWraps_done) return;
    _ensurePawnSaveWraps_done = true;
    const commit = CBZ.cityWorldCommit;
    if (typeof commit === "function" && !commit._pawnWrap) {
      const w = function () { stampTickets(); return commit.apply(this, arguments); };
      w._pawnWrap = true; CBZ.cityWorldCommit = w;
    }
    const col = CBZ.cityWorldCollect;
    if (typeof col === "function" && !col._pawnWrap) {
      const wc = function () { stampTickets(); return col.apply(this, arguments); };
      wc._pawnWrap = true; CBZ.cityWorldCollect = wc;
    }
  }
  // RESTORE: hydrate from the live ledger whenever its object REFERENCE changes
  // (a fresh load, a respawn, a multiplayer adopt).
  let _hydratedLedger = null;
  function hydratePawnFromLedger() {
    const led = g.cityWorld;
    if (!led || led === _hydratedLedger) return;
    _hydratedLedger = led;
    if (Array.isArray(led.cityPawnTickets)) g.cityPawnTickets = led.cityPawnTickets.map((t) => Object.assign({}, t));
  }
  function itemValue(name) { const e = econ(), it = e && e.ITEMS[name]; return it ? (it.value || 0) : 0; }
  function loanOffer(name, where) {
    const v = econ().ITEMS[name]?.tag === "jewelry" ? econ().buyPrice(name) : itemValue(name);
    const hot = CBZ.cityHotCount?.(name) >= econ().count(name) && CBZ.cityHotNewest?.(name);
    const rate = hot && CBZ.cityHotKnown(hot, where) ? CBZ.cityHotCut : 1;
    const principal = Math.max(1, Math.round(v * LOAN_FRAC * rate));
    return { principal, fee: Math.round(principal * LOAN_FEE), redeem: principal + Math.round(principal * LOAN_FEE), term: LOAN_TERM };
  }
  // the canonical engine hook. Accepts a NAME ("Rolex") or a {name} record.
  function pawnLoan(item, where) {
    const e = econ(); if (!e || !CBZ.city) return null;
    const name = (item && item.name) || item;
    if (!name || typeof name !== "string") return null;
    const it = e.ITEMS[name];
    if (!it || (it.tag !== "valuable" && it.tag !== "wearable" && it.tag !== "jewelry")) return null;
    if ((e.count ? e.count(name) : 0) <= 0) return null;
    if (isWorn(name) && e.count(name) <= 1) return null;
    const o = loanOffer(name, where || cityStore?.where || "city");
    if (!(o.principal > 0) || !isFinite(o.principal)) return null;
    const hot = (CBZ.cityHotCount?.(name) || 0) >= e.count(name) ? CBZ.cityHotTake(name) : null;
    if (!e.take(name, 1)) { if (hot) CBZ.cityHotPut(name, hot); return null; }
    CBZ.city.addCash(o.principal);
    const id = "pawn-" + Math.floor(now() * 1000) + "-" + (tickets().length);
    const t = { id, name, hot, principal: o.principal, fee: o.fee, redeem: o.redeem, born: now(), expires: now() + o.term, forfeit: false };
    tickets().push(t);
    if (CBZ.sfx) CBZ.sfx("coin");
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();
    return id;
  }
  function liveTickets() {
    return tickets().filter((t) => t && !t.forfeit).sort((a, b) => a.expires - b.expires);
  }
  // TRUE only when the item actually came back to the player
  function redeemTicket(t) {
    const e = econ(); if (!e || !CBZ.city || !t || t.forfeit) return false;
    if (now() >= t.expires) { forfeit(t); return false; }      // too late — the broker already pulled it
    if (!CBZ.city.canAfford(t.redeem)) { note(fmt$(t.redeem), 1.4); return false; }
    if (!CBZ.city.spend(t.redeem)) return false;
    e.add(t.name, 1);                                          // your item, back in your pocket
    if (t.hot) CBZ.cityHotPut?.(t.name, t.hot);
    t.forfeit = true; t.redeemed = true;                       // close the ticket
    pruneTickets();
    if (CBZ.sfx) CBZ.sfx("coin");
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();
    return true;
  }
  function forfeit(t) {
    if (!t || t.forfeit) return;
    t.forfeit = true;                                          // the broker keeps the collateral
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  function pruneTickets() {
    const arr = tickets(), keep = [];
    for (const t of arr) {
      if (!t) continue;
      if (t.redeemed) continue;
      if (t.forfeit && (now() - (t.expires || 0)) > 30) continue;
      keep.push(t);
    }
    g.cityPawnTickets = keep;
  }

  // ---- THE COUNTER IS CANDIDATES (city/interactions.js registerFixtures) ----
  // The goods, the register, the sell end and the loan end are things in the
  // registry: E does the obvious verb on the one you look at, Q / a tap shows
  // them all.
  function inBounds(S, px, pz) {
    const B = S.bounds;
    return px >= B.minX - 1.5 && px <= B.maxX + 1.5 && pz >= B.minZ - 1.5 && pz <= B.maxZ + 1.5;
  }
  function storeAt(px, pz) {
    for (const S of STORES) if (!S.dead && S.dressed && S.near && inBounds(S, px, pz)) return S;
    return null;
  }
  function sellAll(S) {
    if (S.dead || S.offer || !S.till?.open()) return;
    let total = 0;
    for (const s of sellable3()) total += sellUnits(s.name, s.n, S.where);
    if (total > 0 && CBZ.city) {
      CBZ.city.addCash(total); econ().bumpFenceRep?.(1);
      CBZ.cityBlingPlayerDirty?.(); CBZ.cityWorldCommit?.(); CBZ.sfx?.("coin");
    }
  }
  function sellAllTotal(S) {
    let total = 0;
    for (const s of sellable3()) total += proceeds(s.name, s.n, S.where, fencePrice(s.name)).total;
    return total;
  }
  /* ONE WORD LEADS TO THE NEXT (city/interactions.js `next`): at the sell end "Sell" leads to what (the two he would pay
     most for, and All), what is chosen sits on his counter and the offer is Accept / Reject, nothing else. At the loan end
     "Pawn", and "Redeem" only with a ticket (which one, when there are several). */
  const kept = (raw) => (t, c) => { const s0 = typeof raw === "function" ? raw(t, c) : raw; const VW = CBZ.cityVerbWord; if (VW && VW.keep) VW.keep(s0); return s0; };
  const word = (id, label, fn, next) => ({ id, label: kept(label), fn, next, say: true });
  const sellable3 = () => sellable(false).filter((s) => s.it.tag !== "weapon");
  function offerSet(d) {
    if (!d.store.offer) return [];
    return [word("pawn-accept", "Accept", () => acceptOffer(d.store)), word("pawn-decline", "Reject", () => cancelOffer(d.store, false))];
  }
  function sellSet(d) {
    const list = sellable(false), all = sellable3().length > 1, L = [];
    for (const s of list.slice(0, all ? 2 : 3)) L.push(word("pawn-offer-" + L.length, s.name, () => offerItem(d.store, s.name), () => offerSet(d)));
    if (all) L.push(word("pawn-sell-all", "All " + fmt$(sellAllTotal(d.store)), () => sellAll(d.store)));
    return L;
  }
  function ticketSet() {
    return liveTickets().slice(0, 3).map((t, i) => word("pawn-redeem-" + i, t.name + " " + fmt$(t.redeem), () => redeemTicket(t)));
  }
  const _list = [];
  let fixturesWired = false;
  function wireFixtures() {
    if (fixturesWired || !CBZ.interactions || !CBZ.interactions.registerFixtures) return;
    fixturesWired = true;
    const open = (d) => !!(d.store && d.store.till && d.store.till.open());
    CBZ.interactions.registerFixtures({
      id: "pawn-desk", kind: "pawn-desk", prio: 9, islands: true, thumb: true,
      list: function (ctx, px, pz) {
        const S = storeAt(px, pz);
        if (!S) return null;
        _list.length = 0;
        _list.push(S.sellDesk, S.loanDesk, S.tillCand);
        for (const s of S.goods) _list.push(s);
        return _list;
      },
      reach: function (d) { return d.reach || REACH; },
      dot: function (d) { return d.dot || LOOK_DOT; },
      name: function (d) { return d.good ? d.name : ""; },
      verbs: [
        // the register: what you are holding, rung up
        { id: "pawn-pay", slot: "e", prio: 8, label: (d) => "Buy " + fmt$(d.store.till.total()),
          canShow: (d) => !!d.till && !!d.store.till && d.store.till.held.length > 0 && open(d), onSelect: (d) => d.store.till.pay() },
        // the goods
        { id: "pawn-take", slot: "e", prio: 6, label: (d) => "Take " + fmt$(d.price),
          canShow: (d) => !!d.good && !d.sold && !d.held && !d._taking, onSelect: takeGood },
        { id: "pawn-return", slot: "e", prio: 6, label: "Put back",
          canShow: (d) => !!d.good && d.held && !!(d.store.till && d.store.till.holding(d)), onSelect: returnGood },
        // his number for what is on the counter: Accept / Reject, alone (said again if the words went)
        { id: "pawn-accept", slot: "e", prio: 8, forceYes: true, say: true, label: kept("Accept"),
          canShow: (d) => d.mode === "sell" && !!d.store.offer && open(d), onSelect: (d) => acceptOffer(d.store) },
        { id: "pawn-decline", prio: 4, say: true, label: kept("Reject"),
          canShow: (d) => d.mode === "sell" && !!d.store.offer, onSelect: (d) => cancelOffer(d.store, false) },
        { id: "pawn-sell", slot: "e", prio: 6, forceYes: true, say: true, label: kept("Sell"),
          canShow: (d) => d.mode === "sell" && !d.store.offer && open(d) && sellable(false).length > 0, onSelect: () => {}, next: (d) => sellSet(d) },
        // the loan end
        { id: "pawn-loan", slot: "e", prio: 6, forceYes: true, say: true,
          label: kept((d) => { const t = sellable(true)[0]; return t ? "Pawn " + t.name + " " + fmt$(loanOffer(t.name, d.store.where).principal) : "Pawn"; }),
          canShow: (d) => d.mode === "loan" && open(d) && sellable(true).length > 0,
          onSelect: (d) => { const t = sellable(true)[0]; if (t && open(d)) pawnLoan(t.name, d.store.where); } },
        { id: "pawn-redeem", slot: "e", prio: 4, say: true,
          label: kept(() => { const L = liveTickets(); return L.length === 1 ? "Redeem " + L[0].name + " " + fmt$(L[0].redeem) : "Redeem"; }),
          canShow: (d) => d.mode === "loan" && !!d.store.till && d.store.till.open() && liveTickets().length > 0,
          onSelect: () => { const L = liveTickets(); if (L.length === 1) redeemTicket(L[0]); }, next: () => (liveTickets().length > 1 ? ticketSet() : []) },
      ],
    });
  }

  // ---- GANG CITY's store (self-healing, gunstore pattern) ------------------
  function cityDesc(lot) {
    const b = lot.building, K = CBZ.storeFixtureKit;
    const ox = (b.ox != null ? b.ox : lot.cx), oz = (b.oz != null ? b.oz : lot.cz);
    const W = b.w || 10, D = b.d || 10, WT = 0.4;
    const FY = ((Array.isArray(b.floorTops) && b.floorTops[0] != null) ? b.floorTops[0] : 0.14) + 0.06;   // the fit-out's finished floor
    // (a planned room carries the shell's own inward normal: a town lot's
    //  b.door holds the OUTWARD one, Gang City's the inward)
    const door = (b.shopPlan && b.shopPlan.kind === "pawn") ? { nx: b.shopPlan.inx, nz: b.shopPlan.inz } : (b.door || { x: ox, z: oz - D / 2, nx: 0, nz: 1 });
    const inx = door.nx, inz = door.nz;            // inward unit (one axis is 0)
    const tx = -inz, tz = inx;                     // wall tangent
    const halfIn = (inx !== 0 ? W : D) / 2;        // door wall → centre depth
    const halfTan = (inx !== 0 ? D : W) / 2;
    // the counter the clerk stands behind (fallback: where buildings.js puts it)
    let C = K ? K.counterOf(lot) : null;
    if (!C) {
      const along = inx !== 0;
      C = { x: ox + inx * (halfIn - 2.8), z: oz + inz * (halfIn - 2.8),
            w: along ? 0.8 : Math.min(W - 2, 4.5), d: along ? Math.min(D - 2, 4.5) : 0.8, top: 1.2, tx, tz };
    }
    // A PLANNED SHOP (city/gunstore.js CBZ.shopRoomPlan, on the shell record):
    // the sales room is a room in the shell, the shelving stands on its rear
    // partition (the cage is behind that), and the gun case stands against the
    // side wall in front of the counter, not in the staff's way round it.
    const P = b.shopPlan, SPL = CBZ.shopPlans;
    if (P && P.kind === "pawn" && SPL && K) {
      const R = SPL.room(P, ox, oz), A = R.all;
      const gc = R.w(P.ua + 0.1 + 0.28, P.cv - P.CD / 2 - 1.5);
      return {
        FY: FY, C: C, bounds: A, plan: P,
        wall: { x: R.wall.x, z: R.wall.z, yaw: K.yawOf(tx, tz) },
        runMax: Math.min(R.wallRun, 6.4),
        gunCaseAt: { x: gc.x, z: gc.z, yaw: K.yawOf(tz, -tx) },     // its front to the room (+u)
        floorRuns: floorRuns(P, R),
        inStore: function (x, z) { return x > A.minX - 0.3 && x < A.maxX + 0.3 && z > A.minZ - 0.3 && z < A.maxZ + 0.3; },
      };
    }
    const wIn = halfIn - WT;
    const bounds = { minX: ox - W / 2 + WT, maxX: ox + W / 2 - WT, minZ: oz - D / 2 + WT, maxZ: oz + D / 2 - WT };
    return {
      FY: FY, C: C, bounds: bounds,
      wall: { x: ox + inx * wIn, z: oz + inz * wIn, yaw: K ? K.yawOf(tx, tz) : 0 },
      runMax: Math.min(2 * halfTan - 2 * WT - 0.6, 6.4),
      inStore: function (x, z) { return Math.abs(x - ox) < W / 2 + 0.3 && Math.abs(z - oz) < D / 2 + 0.3; },
    };
  }
  // where the racks go in a planned room: a run each side of the aisle from the
  // door to the counter, a body's width clear of the walls, the queue and the case
  function floorRuns(P, R) {
    const v0 = P.wt + 1.9, v1 = P.cv - P.CD / 2 - 1.7, bays = Math.min(3, Math.floor((v1 - v0) / 1.2)), out = [];
    if (bays < 1) return null;
    for (const s of [-1, 1]) {
      const u = P.doorU + s * 2.15, side = s < 0 ? u - P.ua : P.ub - u;
      if (side < DEPTH + 0.95) continue;                                        // (and room to walk round the back of it)
      const at = R.w(u, v0 + bays * 0.6);
      out.push({ x: at.x, z: at.z, dx: -s * P.inx, dz: -s * P.inz, bays: bays, k: s > 0 ? 1 : 0 });
    }
    return out.length ? out : null;
  }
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
    if (lot && S.lot === lot) return true;
    const sb = S.lot && S.lot.building;
    if (sb && ((b && sameSite(sb, b)) || (realB && sameSite(sb, realB)))) return true;
    const refB = realB || b || (lot && lot.building);
    if (refB && S.cx != null && S.cz != null) {
      const ox = refB.ox != null ? refB.ox : (lot ? lot.cx : null);
      const oz = refB.oz != null ? refB.oz : (lot ? lot.cz : null);
      if (ox != null && oz != null && Math.abs(S.cx - ox) <= (refB.w || 16) * 0.5 + 2 && Math.abs(S.cz - oz) <= (refB.d || 16) * 0.5 + 2) return true;
    }
    return false;
  }

  function ensureCity() {
    const arena = CBZ.city && CBZ.city.arena;
    if (cityStore) {
      if (CITY.arena === arena && !isHostDown(cityStore.lot, cityStore.lot && cityStore.lot.building)) return cityStore;
      disposeStore(cityStore); cityStore = null;
      if (CITY.arena === arena) return null;
    }
    if (!arena || !econ()) return null;
    if (CITY.noLotArena === arena) return null;          // this city has no pawn lot — answered once
    let lot = arena.pawnLot || null;
    if (!(lot && lot.building && lot.building.shop && lot.building.shop.kind === "pawn")) {
      lot = null;
      const lots = (CBZ.city && CBZ.city.shopLots) || arena.lots || [];
      for (let i = 0; i < lots.length; i++) {
        const L = lots[i];
        if (L && L.building && L.building.shop && L.building.shop.kind === "pawn") { lot = L; break; }
      }
      if (!lot && lots.length) { CITY.noLotArena = arena; return null; }
    }
    if (!lot || isHostDown(lot, lot.building)) return null;
    CITY.arena = arena;
    const d = cityDesc(lot);
    cityStore = makeStore(Object.assign(d, { kind: "city", lot: lot, root: arena.root || CBZ.scene,
      clerk: SF() ? SF().cityClerk(lot) : null, where: CBZ.cityPlaceKey ? CBZ.cityPlaceKey(lot) : "city" }));
    return cityStore;
  }
  function dress(S, now) {
    if (!S || S.dressed || S.dead || isHostDown(S.lot, S.lot && S.lot.building)) return;
    SF().stand(S, buildDisplays, now);
  }

  /* ---- THE TOWNS' PAWN SHOPS: the same room (city/towngen.js plans a town
     pawn shop with CBZ.shopRoomPlan as city/buildings.js plans Gang City's).
     A store per lot, made when you come within reach of it and let go (its
     displays, clerk and loan-window glass, CBZ.cityGlassRelease) when you are
     far off again or its town is freed. A piece in your hands, or one on his
     counter for a price, keeps it. */
  const TOWN = new Map();
  const TOWN_MAKE_R = 170, TOWN_FREE_R = 230;
  let townScanT = 0, townArena = null;
  function townStores(dt, live) {
    if (!live) { if (TOWN.size) { TOWN.forEach(disposeStore); TOWN.clear(); } return; }
    townScanT -= dt;
    if (townScanT > 0) return;
    townScanT = 0.8;
    const arena = CBZ.city && CBZ.city.arena, P = CBZ.player;
    if (!arena || !P || !econ()) return;
    if (townArena !== arena) { TOWN.forEach(disposeStore); TOWN.clear(); townArena = arena; }   // a new run: a new city
    TOWN.forEach(function (S, lot) {
      const b = lot.building, gone = !b || !b.group || !b.group.parent || isHostDown(lot, b);
      if (!S.dead && !gone && Math.hypot(P.pos.x - lot.cx, P.pos.z - lot.cz) <= TOWN_FREE_R) return;
      if (!S.dead && !gone && ((S.till && S.till.held.length) || S.offer)) return;
      disposeStore(S);
      TOWN.delete(lot);
    });
    const lots = arena.shopLots || [];
    for (let i = 0; i < lots.length; i++) {
      const L = lots[i];
      if (!L || !L.town || TOWN.has(L) || (cityStore && cityStore.lot === L)) continue;
      const b = L.building;
      if (!b || !b.shop || b.shop.kind !== "pawn" || !b.shopPlan || !b.group || !b.group.parent || isHostDown(L, b)) continue;
      if (Math.hypot(P.pos.x - L.cx, P.pos.z - L.cz) > TOWN_MAKE_R) continue;
      try {
        TOWN.set(L, makeStore(Object.assign(cityDesc(L), { kind: "city", lot: L, root: arena.root || CBZ.scene,
          clerk: SF() ? SF().cityClerk(L) : null, where: CBZ.cityPlaceKey ? CBZ.cityPlaceKey(L) : "city" })));
      } catch (e) { console.error("[town pawn shop]", e); }
    }
  }

  /* ---- THE ISLANDS: one pawn shop per building (CBZ.islandVenue "pawn") --- */
  // (the island fit-out is a generator on the island build's slice clock, CBZ.sliceLate)
  function lateFit() { return !!(CBZ.sliceLate && CBZ.sliceLate()); }
  function* islandFit(b, lot, job) {
    const F = SF(), IV = CBZ.islandVenue, K = CBZ.storeFixtureKit;
    if (!F || !IV || !K || !econ()) return null;
    const P0 = F.plan(b, { backRoom: true });
    if (!P0) return null;
    IV.clear(b, 0);
    const shell = F.shellSteps ? yield* F.shellSteps(P0, lot, { goods: "boxes", wall: 0xd6cdb8, trim: 0x5a4a38, safeGrade: "office", safeOf: 12000 }) : F.shell(P0, lot, { goods: "boxes", wall: 0xd6cdb8, trim: 0x5a4a38, safeGrade: "office", safeOf: 12000 });
    if (lateFit()) yield 0;
    const gd = F.gunDescriptor(P0);                         // the same counter line as the gun shop
    const zone = F.counterZone(P0, gd);
    const c = P0.cust, wp = P0.w(P0.xc, P0.wallFace);
    const clerk = F.postedClerk({ b: b, lot: lot, lx: zone.post.lx, lz: zone.post.lz, face: zone.post.face, armed: "Shotgun", job: "pawnbroker", via: zone.route.via, door: zone.route.door });
    F.register(P0, gd, clerk, gd.counter.L * 0.27, (lot.name || "pawn shop") + " register");   // behind the teller cage
    const S = makeStore({
      kind: "island", lot: lot, FY: P0.fy, root: CBZ.scene, clerk: clerk, where: F.whereKey(lot.island),
      C: { x: gd.counter.x, z: gd.counter.z, w: gd.counter.w, d: gd.counter.d, top: gd.counter.top, tx: gd.counter.tx, tz: gd.counter.tz },
      wall: { x: wp.x, z: wp.z, yaw: K.yawOf(c.z, -c.x) },
      runMax: Math.min(6.4, P0.W - 1.6), bounds: P0.room,
      inStore: function (x, z) { return P0.inside(x, z, 0.4); }, nearDoor: P0.nearDoor, behind: zone.behind,
    });
    // the rest of a real pawn shop round the counter (city/shopfloor.js)
    if (lateFit()) yield 0;
    if (F.dressShop) { try { if (F.dressShopSteps) yield* F.dressShopSteps(P0, lot, "pawn", gd); else F.dressShop(P0, lot, "pawn", gd); } catch (e) { console.error("[pawn shop dress]", e); } }
    return function () { disposeStore(S); shell.dispose(); };
  }
  if (CBZ.islandVenue && CBZ.islandVenue.on) CBZ.islandVenue.on("pawn", islandFit);

  // ---- per-frame --------------------------------------------------------------
  function tickStore(S, dt, live) {
    const P = CBZ.player;
    const down = isHostDown(S.lot, S.lot && S.lot.building);
    if (!live || !P || down) {
      if (S.group && S.group.visible) S.group.visible = false;
      S.near = false;
      if (S.offer) cancelOffer(S, true);
      if (down && !S.dead) {
        disposeStore(S);
        if (S === cityStore) cityStore = null;
        if (S.lot && TOWN.get(S.lot) === S) TOWN.delete(S.lot);
      }
      return;
    }
    for (const s of S.goods) if (s.sold) { s.restockT -= dt; if (s.restockT <= 0 && (!CBZ.unseenAge || CBZ.unseenAge(s, { x: s.x, y: s.y, z: s.z, r: 0.4, h: 0.4 }))) setSold(s, false); }
    const dx = P.pos.x - S.cx, dz = P.pos.z - S.cz, d2 = dx * dx + dz * dz;
    const far = SF().range(S);
    if (!S.dressed && far) dress(S);
    const near = S.dressed && far > 1;
    if (S.group && S.group.visible !== near) S.group.visible = near;
    if (near) lookFrom(S);
    S.near = near;
    const inside = S.inStore(P.pos.x, P.pos.z);
    if (S.clerk && S.clerk.look) S.clerk.look(inside ? P.pos.x : null, P.pos.z);
    if (S.clerk) S.clerk.tick(dt);
    if (S.till) S.till.tick(dt);
    // walked off from his counter, or he is gone: your piece comes back with you
    if (S.offer && (!inside || P.dead || !S.till || !S.till.open() || Math.hypot(P.pos.x - S.sellDesk.x, P.pos.z - S.sellDesk.z) > 5)) cancelOffer(S, true);
  }
  SF().part(STORES, dress, function () { townScanT = 0; townStores(0, true); });
  CBZ.onUpdate(39, function (dt) {
    // persistence wrap+hydrate run EVERY frame, regardless of mode: the ledger
    // can be swapped (load/respawn/MP-adopt) while we're outside the city too.
    ensurePawnSaveWraps();
    hydratePawnFromLedger();
    const econMode = !!g && (CBZ.economyMode ? CBZ.economyMode(g.mode) : g.mode === "city");
    const cityLive = econMode && !!(CBZ.cityArenaLive ? CBZ.cityArenaLive() : (g.mode === "city"));
    if (cityLive) ensureCity();
    townStores(dt, cityLive);
    if (econMode) {
      wireFixtures();
      // tickets count down in real seconds; lapse → forfeit (broker keeps it).
      const arr = tickets();
      if (arr.length) {
        const t0 = now();
        for (const t of arr) if (t && !t.forfeit && t0 >= t.expires) forfeit(t);
        pruneTickets();
      }
    }
    for (let i = STORES.length - 1; i >= 0; i--) {
      const S = STORES[i];
      tickStore(S, dt, S.kind === "city" ? cityLive : (econMode && g.mode !== "city"));
    }
  });
  if (CBZ.onBuildingDown) CBZ.onBuildingDown(function (lot, b, realB) {
    for (let i = STORES.length - 1; i >= 0; i--) {
      const S = STORES[i];
      if (!matchStoreHost(S, lot, b, realB)) continue;
      disposeStore(S);
      if (S === cityStore) cityStore = null;
      if (S.lot && TOWN.get(S.lot) === S) TOWN.delete(S.lot);
    }
  });

  // ---- public hooks (contracts E + F; gunstore/jewelry-style) ----------------
  // and over the counter (city/shops.js): the cheapest things he has standing there
  (CBZ.counterGoods = CBZ.counterGoods || []).push(function (lot) {
    if (!lot || lot.kind !== "pawn" || !CBZ.cityPawnLive(lot)) return null; const S = TOWN.get(lot) || cityStore, L = []; if (!S || !S.dressed || !S.goods || !S.till || !S.till.open()) return null;
    for (const s of S.goods) if (!s.sold && !s.held && !s._taking) L.push({ name: s.name, price: s.price, sell: function () { if (!CBZ.city.spend(s.price)) return false; if (CBZ.cityTill && CBZ.cityTill.sale) CBZ.cityTill.sale(lot, { amt: s.price, name: s.name, you: true }); if (s.gun && CBZ.cityGiveWeapon) CBZ.cityGiveWeapon(s.name); if (s.model) s.model.visible = false; goodYours(s); setSold(s, true); if (CBZ.sfx) CBZ.sfx("coin"); return true; } });
    return L;
  });
  CBZ.cityPawnLive = function (lot) {
    if (lot && TOWN.has(lot)) return !TOWN.get(lot).dead;
    return !!(cityStore && !cityStore.dead && (!lot || lot === cityStore.lot));
  };
  // the canonical collateral-loan engine (contract [E]). NAME or {name} record.
  CBZ.cityPawnLoan = function (item) { ensureCity(); return pawnLoan(item); };
  CBZ.cityPawnLot = function () { return (cityStore && cityStore.lot) || null; };
  // harness handle: fence one unit straight (no counter scene)
  CBZ.cityPawnSell = function (name) {
    if (!CBZ.city) return false;
    const paid = sellUnits(name, 1, cityStore?.where || "city");
    if (!paid) return false;
    CBZ.city.addCash(paid);
    econ().bumpFenceRep?.(1);
    CBZ.cityBlingPlayerDirty?.();
    return true;
  };
  CBZ.cityPawnRedeem = function (id) {
    const t = tickets().find((x) => x && x.id === id && !x.forfeit);
    if (!t) return false; return redeemTicket(t);   // propagate the REAL result (don't lie on a no-op)
  };
  CBZ.cityPawnFenceQuote = function (name) { return fencePrice(name); };
  CBZ.cityPawnState = function () {
    return {
      live: !!cityStore,
      sellable: sellable(false).map((s) => ({ name: s.name, n: s.n, fence: fencePrice(s.name), hot: CBZ.cityHotCount ? CBZ.cityHotCount(s.name) : 0 })),
      tickets: liveTickets().map((t) => ({ id: t.id, name: t.name, principal: t.principal, redeem: t.redeem, left: Math.max(0, Math.round(t.expires - now())) })),
    };
  };
  // the lab's handle (tools/lab/storeshelf.js __pawnShelf): a store from a
  // plain description, its displays built now, no city and no clerk
  CBZ.pawnShopBuildNow = function (d) {
    const S = makeStore(Object.assign({ kind: "lab", where: "city", inStore: function () { return false; } }, d));
    SF().stand(S, buildDisplays, true); if (S.group) S.group.visible = true;
    return S;
  };
  CBZ.pawnShops = function () {
    return STORES.map(function (S) {
      return { kind: S.kind, name: (S.lot && S.lot.name) || null, dressed: S.dressed, goods: S.goods.length,
        onSale: S.goods.filter(function (s) { return !s.sold && !s.held; }).length,
        holding: S.till ? S.till.held.length : 0, offer: S.offer ? { name: S.offer.name, price: S.offer.price, hot: S.offer.knows } : null,
        clerk: !!(S.clerk && S.clerk.alive()) };
    });
  };
})();
