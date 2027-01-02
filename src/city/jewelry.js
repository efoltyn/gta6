/* ============================================================
   city/jewelry.js — THE JEWELLER: real pieces under real glass. Buy the
   ice, or break the case.

   Owner (2026-10-22): "every gun, or piece of jewelry. It's actual
   jewelry." Every piece in the cases is the piece you wear (entities/
   jewelry_kit.js, entities/watch.js make both): the watches drawn distinct
   at real size over velvet pillows (a steel dress watch, a diver, a two-tone
   gold chrono, a bust-down), chains on velvet neck forms, rings on ivory
   finger cones, the grill and the tiara on cushions. Names, prices and looks
   come from cityEcon.itemsByTag("jewelry"), so the case, the price and the
   piece on your body are the same record.

   THE CASES are counter-height showcases (kick plinth, walnut — the vault:
   gunmetal — cabinet with a brass inlay and clerk-side doors, a velvet deck
   and a raised step, the glass box framed in brass, lit inside only). Two
   retail cases up front, a feature island with the headline watches, and
   the VAULT behind the counter at the clerk's back with the steal-only crown
   pieces. THREE ways in:
   • BUY — [Buy] the piece you are looking at in a case the clerk is behind:
     cash (then bank) leaves, the REAL item is yours and city/bling.js puts
     it on your body the same frame. Pawn it later for a haircut.
   • LOUD — a bullet, a swing or [Smash] breaks the glass (Gang City's panes
     are city glass, CBZ.cityRegisterGlass; the islands' are CBZ.islandGlass,
     the same rounds break both). The alarm screams, the burglary is
     reported (CBZ.cityCrime: the clerk is an eyewitness), and [Grab] takes
     piece after piece while you stand there. All of it is hot.
   • QUIET — at night, on a case the clerk can't see, a slow pry takes one
     piece without the alarm; every pull risks him turning round.
   Cases restock on a ~10-minute timer.

   GANG CITY'S SHOP IS A ROOM (2026-12-05). It was its whole 27 m shell, the
   crown case in the open under a street window. It stands on the same plan
   as the gun shop now (CBZ.shopRoomPlan; city/shopplans.js places the cases):
   retail cases down both side walls, the island, the counter right across
   the room, and the crown case in the strongroom behind the counter wall,
   beside the shop's safe.

   ONE STORE PER SHOP: Gang City's (its case anchors stamped
   lot.building.jewelry by city/buildings.js) and one per island jeweller
   (CBZ.islandVenue "jewelry": the floor cleared, the counter across the
   room, the vault behind it, a jeweller at his post).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.onUpdate) return;
  const THREE = window.THREE;
  const g = CBZ.game;

  const RESTOCK = 600;       // seconds an EMPTIED case stays bare (insurance re-stock)
  const REACH = 2.8;         // you smash/grab/pry at arm's length
  const LOOK_DOT = 0.55;     // you act on the case you're LOOKING at
  const PRY_TIME = 4.2;      // seconds a quiet pry takes (slow = the price of silence)
  const PRY_RISK = 0.22;     // per finished pry: chance the clerk turns around
  const NIGHT_MIN = 0.5;     // CBZ.nightAmount past this = dark enough to case it
  const ALARM_TIME = 18;     // how long the alarm screams after a smash
  const CASE_W = 1.35, CASE_D = 0.85;   // glass case footprint (long side faces the aisle)

  /* What each case HOLDS, by its number (an anchor's `stock`): 0 1 the front pair, 2 the feature island, 3 the vault, 4 to 7 the
     rest of the side cases of a bigger shop. rows: from the front glass back, what lies in each, side by side, as many of each as fit
     (visualIds of the cityEcon jewelry tag: every one is for sale). back: what stands along the back, one of each.
     { loot }: a steal-ONLY jackpot (a $250k necklace, a $5M rock isn't on the retail floor), fenced at the pawn. */
  const STOCK = [
    { rows: [["watch_steel", "watch_black"], ["watch_chrono", "watch_twotone"], ["watch_diver", "watch_blue"]], back: ["watch_gmt", "watch_steel", "watch_gmt", "watch_diver", "watch_gmt"] },
    { rows: [["ring_diamond"], ["ring_diamond"]], back: ["chain_gold", "grill_diamond", "chain_iced", "ring_monarch", "chain_regent"] },
    { rows: [["watch_gold", "watch_octagon"], ["watch_thin", "watch_moon"], ["watch_iced", "watch_tonneau"]], back: ["watch_bluewater", "watch_iced", "watch_repeater"] },
    { back: [{ loot: "Diamond Necklace" }, { loot: "Diamond Tiara" }, { loot: "Engagement Ring" }] },
    { rows: [["watch_field", "watch_mesh"], ["watch_pilot", "watch_field"], ["watch_mesh", "watch_pilot"]], back: ["watch_pilot", "watch_field", "watch_mesh", "watch_pilot"] },
    { rows: [["watch_digital", "watch_shock"], ["watch_smart"], ["watch_shock", "watch_digital"]], back: ["watch_smart", "watch_shock", "watch_smart", "watch_shock"] },
    { rows: [["watch_dress", "watch_tank"], ["watch_moon", "watch_dress"], ["watch_tank", "watch_twotone"]], back: ["watch_thin", "watch_moon", "watch_tank", "watch_dress"] },
    { rows: [["ring_diamond"], ["ring_diamond"]], back: ["chain_iced", "chain_gold", "chain_gold", "chain_iced"] },
  ];
  const RING_RESTOCK_ODDS = 0.35;   // the $5M rock returns to the vault this often

  const STORES = [];
  let cityStore = null;

  function econ() { return CBZ.cityEcon || null; }
  function SF() { return CBZ.shopFloor || null; }
  function fmt$(n) { n = Math.round(n || 0); return "$" + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }

  // ---- the BUYABLE catalog, keyed by visualId -------------------------------
  let CAT = null;
  function catalog() {
    if (CAT) return CAT;
    const e = econ(); if (!e || !e.itemsByTag) return null;
    CAT = {};
    const arr = e.itemsByTag("jewelry") || [];
    for (let i = 0; i < arr.length; i++) { const it = arr[i]; if (it && it.visualId) CAT[it.visualId] = it; }
    return CAT;
  }
  function resolvePiece(slot) {
    const e = econ(); if (!e) return null;
    if (typeof slot === "string") slot = { id: slot };
    if (slot && slot.id) {
      const cat = catalog(); const rec = cat && cat[slot.id];
      if (!rec) return null;
      const label = (rec.label || rec.name || "").replace(/\s*\(Composable\)\s*$/i, "");
      return { name: rec.name, label, value: rec.value | 0,
               drip: rec.drip | 0, visualId: rec.visualId, kind: rec.visualId, buyable: true };
    }
    const name = slot && slot.loot;
    if (!name) return null;
    const it = e.ITEMS && e.ITEMS[name]; if (!it) return null;
    const value = (e.buyPrice && e.buyPrice(name)) || it.value || 0;
    return { name, label: name, value, drip: it.drip | 0, visualId: null, kind: name, buyable: false,
             showpiece: name === "Engagement Ring" };
  }

  /* ---- THE PIECES, at real size (x DISPLAY) ------------------------------ */
  const DISPLAY = 1.2;
  const PI = Math.PI;
  const PR = 0.03;
  function watchLook(kind) { const cat = catalog(), it = cat && cat[kind]; return it && it.slot === "watch" ? it.blingLook : null; }
  function buildWatch(kind, grp) {
    const W = CBZ.wristwatch;
    if (W && W.display) grp.add(W.display(watchLook(kind) || "steel", PR, 35 * PI / 180));
    return grp;
  }
  const DISPLAY_KIT = {
    chain_regent: ["necklace", "regent"], ring_monarch: ["ring", "monarch"],
    chain_gold: ["necklace", "curb"], chain_iced: ["necklace", "cuban"], "Diamond Necklace": ["necklace", "riviera"],
    ring_diamond: ["ring", "solitaire"], "Engagement Ring": ["ring", "rock"],
    grill_diamond: ["grill"], "Diamond Tiara": ["tiara"],
  };
  function buildPiece(kind) {
    const grp = new THREE.Group();
    const D = CBZ.jewel && CBZ.jewel.display, how = DISPLAY_KIT[kind] || ["ring", "pinky"];
    if (watchLook(kind)) buildWatch(kind, grp);
    else if (D) {
      if (how[0] === "necklace") grp.add(D.necklace(how[1], 0.036 / DISPLAY));
      else if (how[0] === "ring") grp.add(D.ring(how[1]));
      else if (how[0] === "grill") grp.add(D.grill());
      else if (how[0] === "tiara") grp.add(D.tiara());
    }
    grp.userData.jewelDisplay = kind;
    grp.scale.setScalar(DISPLAY);
    return grp;
  }

  /* ---- THE CASE: a counter-height showcase ------------------------------- */
  const DECK = 0.68, GLASS_H = 0.34, STEP_H = 0.05, STEP_D = 0.3, STEP_Z = -0.14;
  const MOUNTS = { chain_regent: "neck", ring_monarch: "finger", chain_gold: "neck", chain_iced: "neck", "Diamond Necklace": "neck", ring_diamond: "finger", "Engagement Ring": "finger", "Diamond Tiara": "pillow", grill_diamond: "pillow" };
  const mountOf = function (kind) { return MOUNTS[kind] || (watchLook(kind) ? "watch" : null); };
  // Loose pieces at the pawn counter use the same dies and movements as
  // the showcase. Share their immutable geometry across every subsequent
  // offer, without retaining any animation handles or a wearer.
  const looseModels = new Map();
  CBZ.cityJewelryLoose = function (kind) {
    if (!mountOf(kind)) return null;
    if (!looseModels.has(kind)) {
      const src = buildPiece(kind);
      if (!src.children.length) return null;
      src.scale.setScalar(1);
      if (mountOf(kind) === "finger") src.rotation.x = -PI / 2;
      src.updateMatrixWorld(true);
      const prop = new THREE.Group(), base = new THREE.Box3().setFromObject(src, true).min.y;
      src.traverse(o => {
        if (!o.isMesh) return;
        const piece = new THREE.Mesh(o.geometry, o.material);
        piece.geometry._shared = true;
        piece.applyMatrix4(o.matrixWorld);
        piece.position.y -= base;
        if (o.userData.live) piece.userData.live = true;          // (a watch's hands: city/itemassets.js bakes the rest)
        prop.add(piece);
      });
      prop.userData.jewelDisplay = kind;
      looseModels.set(kind, prop);
    }
    return looseModels.get(kind).clone();
  };
  const VELVET = 0x1d1b22, PILLOW = 0x756c5e;
  // what a piece stands on (a watch lies round its own pillow); where the piece itself goes
  function buildMount(k, kind, x, y, z) {
    const mk = mountOf(kind) || "pillow";
    if (mk === "neck") {
      k.box(x, y + 0.006, z, 0.16, 0.012, 0.09, VELVET);
      k.cyl(x, y + 0.062, z, 0.05, 0.1, 0.1, VELVET, "solid", 0, 0, 0, 24);
      k.cyl(x, y + 0.165, z, 0.034, 0.042, 0.11, VELVET, "solid", 0, 0, 0, 20);
      k.cyl(x, y + 0.224, z, 0.03, 0.034, 0.008, VELVET, "solid", 0, 0, 0, 20);
      return { y: y + 0.17, z: z };
    }
    if (mk === "finger") {
      k.cyl(x, y + 0.005, z, 0.017, 0.019, 0.01, 0x1a1a1c, "gloss");
      k.cyl(x, y + 0.04, z, 0.0085, 0.0145, 0.06, PILLOW, "solid", 0, 0, 0, 14);
      return { y: y + 0.042, z: z };
    }
    if (mk === "watch") return { y: y - 0.002, z: z };
    k.cyl(x, y + 0.012, z, 0.07, 0.072, 0.024, VELVET, "solid", 0, 0, 0, 24);
    return { y: y + 0.024, z: z };
  }

  /* ---- WHAT IS IN THE CASES IS DRAWN BY KIND ----------------------------------
     All the steel watches of a shop are one mesh drawn many times: a light one across the shop, the whole of it (its hands, its
     crystal, each link: entities/watch.js shelf) for the few in front of him. A piece is a place (S.stock), not an object; it
     becomes one (thing) when a hand takes it. */
  const MODELS = Object.create(null), ZERO = new THREE.Matrix4().makeScale(0, 0, 0), LEAN = -0.34;       // (a watch leans back on its pillow, to whoever looks down on it)
  const CLOSE_R = 2.1, CLOSE_N = function () { return CBZ.isMobileDevice ? 6 : 18; }, MID_R = function () { return CBZ.isMobileDevice ? 2.2 : 3.4; };
  function modelOf(kind) {
    if (MODELS[kind]) return MODELS[kind];
    const W = CBZ.wristwatch, look = watchLook(kind), of = function (q) { return [{ geo: q.geo, mat: q.mat, m: null }]; };
    if (look && W && W.shelf) return (MODELS[kind] = { levels: [of(W.shelf(look, 2, PILLOW)), of(W.shelf(look, true, PILLOW)), of(W.shelf(look, false, PILLOW))], watch: true });
    const g = buildPiece(kind), far = []; g.updateMatrixWorld(true);
    g.traverse(function (o) { if (o.isMesh) { o.geometry._shared = true; if (CBZ.putAway) CBZ.putAway(o.geometry); far.push({ geo: o.geometry, mat: o.material, m: o.matrixWorld.clone() }); } });
    return (MODELS[kind] = { levels: [far], watch: false });
  }
  const _sm = new THREE.Matrix4(), _sp = new THREE.Vector3(), _sq = new THREE.Quaternion(), _se = new THREE.Euler(), _ss = new THREE.Vector3();
  // how much of a piece is drawn: 0 across the shop, 1 a few steps off, 2 (the whole of it) in front of the eye
  function standStock(S) {
    const by = Object.create(null); S.stock = by;
    for (const cs of S.cases) for (const p of cs.pieces) { const e = by[p.kind] || (by[p.kind] = { items: [], levels: [] }); p.set = e; p.level = 0; e.items.push(p); }
    for (const kind in by) {
      const e = by[kind], M = modelOf(kind); e.levels = M.levels.map(function (qs, i) { return qs.map(function (q) {
        const m = new THREE.InstancedMesh(q.geo, q.mat, i === 2 ? Math.min(e.items.length, CLOSE_N()) : e.items.length); m.castShadow = m.receiveShadow = false; m.userData.q = q; m.name = "jewels"; m.count = 0; m.visible = false; S.group.add(m); return m;
      }); });
      syncStock(e);
    }
  }
  function syncStock(e) {
    e.levels.forEach(function (ms, i) {
      const L = e.items.filter(function (p) { return !p.taken && !p.held && Math.min(p.level, e.levels.length - 1) === i; });
      for (const m of ms) { const q = m.userData.q.m; for (let j = 0; j < L.length; j++) m.setMatrixAt(j, q ? _sm.multiplyMatrices(L[j].m, q) : L[j].m); m.count = L.length; m.visible = L.length > 0; m.instanceMatrix.needsUpdate = true; m.boundingSphere = null; }
    });
  }
  function closer(S, eye) {
    if (!S.stock || (S.eye && S.eye.distanceToSquared(eye) < 0.02)) return; S.eye = (S.eye || new THREE.Vector3()).copy(eye);
    const L = []; for (const kind in S.stock) { const e = S.stock[kind]; if (e.levels.length > 1) for (const p of e.items) { p.d = p.at.distanceTo(eye); p.next = p.d < MID_R() ? 1 : 0; if (p.d < CLOSE_R && !p.taken) L.push(p); } }
    L.sort(function (a, b) { return a.d - b.d; }); for (let i = Math.min(L.length, CLOSE_N()) - 1; i >= 0; i--) L[i].next = 2;
    for (const kind in S.stock) { const e = S.stock[kind]; if (e.levels.length < 2) continue; let turned = false; for (const p of e.items) if (p.level !== p.next) { p.level = p.next; turned = true; } if (turned) syncStock(e); }
  }
  CBZ.cityJewelryNearer = function (eye) { for (const S of STORES) if (S.dressed) closer(S, eye); };       // (the lab's camera)
  // the piece itself, for a hand to take: it stands where its place in the case was
  function thing(p, S) {
    if (p.model) return p.model;
    const g = buildPiece(p.kind), M = modelOf(p.kind); p.m.decompose(g.position, g.quaternion, _ss); if (M.watch) { g.position.y += 0.036 * DISPLAY; }
    S.group.add(g); p.model = g; p.held = true; syncStock(p.set); return g;
  }

  // the dressed jewellery counter: walnut cladding, brass trim, a white stone
  // worktop, the till and card reader at one end, a velvet service mat and a
  // loupe where the jeweller shows you the piece, a countertop mirror.
  function dressCounter(S, group, FY) {
    const K = CBZ.storeFixtureKit;
    const C = S.C;
    if (!C || !K) return;
    const L = Math.max(C.w, C.d), D = Math.min(C.w, C.d);
    const k = K.create({ seen: true }).frame(C.x, 0, C.z, K.yawOf(C.tx, C.tz));
    const top = K.dressCounter(k, L, D, C.top, FY, { clad: 0x3a2618, trim: 0xc9a44a, work: 0xe9e5dc, kick: 0x151210 });
    K.till(k, -L / 2 + 0.55, top, D);
    k.box(0.15, top + 0.003, 0.1, 0.42, 0.006, 0.3, 0x14101a);                             // service mat
    k.cyl(0.05, top + 0.014, 0.12, 0.012, 0.014, 0.018, 0x1a1a1c, "gloss");                 // loupe
    k.cyl(0.05, top + 0.024, 0.12, 0.011, 0.011, 0.004, 0xdcecf2, "glass");
    const mx = Math.min(L / 2 - 0.25, 0.9);                                                  // countertop mirror
    k.cyl(mx, top + 0.01, 0.15, 0.07, 0.075, 0.02, 0xc9a44a, "metal");
    k.cyl(mx, top + 0.08, 0.15, 0.008, 0.008, 0.12, 0xc9a44a, "metal");
    k.cyl(mx, top + 0.24, 0.15, 0.115, 0.115, 0.018, 0xc9a44a, "metal", PI / 2, 0, 0, 28);
    k.cyl(mx, top + 0.24, 0.16, 0.105, 0.105, 0.004, 0xd8e2e8, "metal", PI / 2, 0, 0, 28);
    // a counter that runs the width of the room (a planned shop,
    // CBZ.shopRoomPlan) is served at two more places: a mat and a mirror at
    // each, a ring stick, a tray of ring boxes shut
    if (L > 7) {
      for (const sx of [-L * 0.3, L * 0.3]) {
        k.box(sx, top + 0.003, 0.1, 0.42, 0.006, 0.3, 0x14101a);
        k.cyl(sx + 0.75, top + 0.01, 0.15, 0.07, 0.075, 0.02, 0xc9a44a, "metal");
        k.cyl(sx + 0.75, top + 0.08, 0.15, 0.008, 0.008, 0.12, 0xc9a44a, "metal");
        k.cyl(sx + 0.75, top + 0.24, 0.15, 0.115, 0.115, 0.018, 0xc9a44a, "metal", PI / 2, 0, 0, 28);
        k.cyl(sx + 0.75, top + 0.24, 0.16, 0.105, 0.105, 0.004, 0xd8e2e8, "metal", PI / 2, 0, 0, 28);
        k.cyl(sx - 0.38, top + 0.012, 0.06, 0.012, 0.007, 0.26, 0x2a2420, "gloss", 0, 0, PI / 2, 10);       // the ring stick
        k.box(sx - 0.4, top + 0.012, -0.12, 0.26, 0.024, 0.14, 0x1a1016);                                     // the tray
        for (let i = 0; i < 3; i++) k.box(sx - 0.48 + i * 0.08, top + 0.045, -0.12, 0.055, 0.042, 0.055, [0x5a1a2a, 0x1c2a4a, 0x1a1a1c][i]);   // ring boxes
      }
    }
    k.build(group);
    if (S.kind === "island") {
      const a = k.world(-L / 2 - 0.04, -D / 2 - 0.06), b = k.world(L / 2 + 0.04, D / 2 + 0.06);
      const c = { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z), y0: FY, y1: C.top + 0.05 };
      SF().wall(S, c);
    }
  }

  /* ---- THE GLASS --------------------------------------------------------
     Gang City's case panes are city glass (city/buildings.js: bullets,
     blasts, the re-glaze). The islands' are CBZ.islandGlass panes
     (city/shopfloor.js): the same rounds break them (fpsmode calls
     CBZ.islandGlassRay where the city calls cityShatterRay). */
  let CASE_GLASS = null;                          // (clear, as a showcase's is: a street front's throws the sky back and hides what is in it)
  function caseGlass() {
    if (!CASE_GLASS) { CASE_GLASS = new THREE.MeshPhongMaterial({ color: 0xdcecf2, specular: 0x9aa4aa, shininess: 160, transparent: true, opacity: 0.07, depthWrite: false }); CASE_GLASS._shared = true; CASE_GLASS.name = "showcase"; }
    return CASE_GLASS;
  }
  function addPane(S, group, x, y, z, w, h, d) {
    if (S.kind === "city") { const r = CBZ.cityRegisterGlass ? CBZ.cityRegisterGlass(group, x, y, z, w, h, d, 0, 0, null) : null; if (r && r.mesh) r.mesh.material = caseGlass(); return r; }
    if (!CBZ.islandGlass) return null;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), caseGlass());
    m.position.set(x, y, z); m.renderOrder = 1; m.castShadow = false;
    group.add(m);
    const rec = CBZ.islandGlass.add({ x: x, y: y, z: z, hw: w / 2, hh: h / 2, hd: d / 2, mesh: m });
    S.panes.push(rec);
    return rec;
  }
  function breakPane(S, cs) {
    if (!cs.pane || cs.pane.shattered) return;
    if (S.kind === "city") { if (CBZ.cityShatter) CBZ.cityShatter(cs.x, cs.z, 0.8, { directPlayer: true }); }
    else if (CBZ.islandGlass) CBZ.islandGlass.burst(cs.pane, null);
  }
  function mendPane(S, cs) {
    if (!cs.pane) return;
    if (S.kind === "city") { cs.pane.shattered = false; cs.pane.cracked = false; if (cs.pane.mesh) cs.pane.mesh.visible = true; }
    else if (CBZ.islandGlass) CBZ.islandGlass.mend(cs.pane);
  }

  /* ---- A STORE -----------------------------------------------------------
     d: { kind, lot, jw (bounds, tx, tz, cases [{x, z, tier, vault}], name),
          C (the counter: x, z, w, d, top, tx, tz), FY, root, clerk, where,
          inStore(x, z) } */
  function makeStore(d) {
    const jw = d.jw;
    const S = {
      kind: d.kind, lot: d.lot, jw: jw, C: d.C, FY: d.FY, root: d.root, clerk: d.clerk, where: d.where, inStore: d.inStore,
      group: null, cases: [], panes: [], cols: [], dressed: false, near: false, dead: false, pry: null, alarmT: 0,
      cx: (jw.bounds.minX + jw.bounds.maxX) / 2, cz: (jw.bounds.minZ + jw.bounds.maxZ) / 2,
    };
    STORES.push(S);
    return S;
  }
  function disposeStore(S) {
    if (!S || S.dead) return;
    if (S.making) S.making.drop();
    for (const cs of S.cases) if (cs.job) { cs.job.off(); cs.job = null; }
    S.dead = true;
    const i = STORES.indexOf(S); if (i >= 0) STORES.splice(i, 1);
    for (const p of S.panes) if (CBZ.islandGlass) CBZ.islandGlass.remove(p);
    S.panes.length = 0;
    // a town jeweller's case glass is city glass: it goes back with the store
    if (S.kind === "city" && CBZ.cityGlassRelease) CBZ.cityGlassRelease(S.cases.map(function (cs) { return cs.pane; }));
    if (S.group) { if (S.group.parent) S.group.parent.remove(S.group); if (SF()) SF().disposeTree(S.group); }
    if (SF()) SF().dropCols(S.cols);
    if (S.clerk && S.clerk.dispose) S.clerk.dispose();
    S.group = null; S.cases = []; S.stock = null;
  }

  /* A CABINET ON THE WALL behind the counter: glass shelves lit from above, a row of watches on each at the height of the eye. */
  const WALL_D = 0.30, WALL_Y = 1.02, WALL_H = 1.12;
  function* wallCase(S, cs, k, rows, lay, yawA, few) {
    const FY = S.FY, W = CASE_W, y0 = FY + WALL_Y, y1 = y0 + WALL_H, zb = -WALL_D / 2, zf = WALL_D / 2, WOOD = 0x4a3020, BRASS = 0xc9a44a, n = few ? 7 : 10, step = WALL_H / Math.max(1, rows.length);
    k.box(0, (y0 + y1) / 2, zb + 0.01, W, WALL_H, 0.02, 0x2a2c33);
    for (const sx of [-1, 1]) k.box(sx * (W / 2 + 0.02), (y0 + y1) / 2, 0, 0.04, WALL_H + 0.08, WALL_D, WOOD);
    for (const y of [y0 - 0.02, y1 + 0.02]) k.box(0, y, 0, W, 0.04, WALL_D, WOOD);
    for (const sx of [-1, 1]) k.box(sx * (W / 2 - 0.004), (y0 + y1) / 2, zf - 0.006, 0.012, WALL_H, 0.014, BRASS, "metal");
    for (const y of [y0 + 0.006, y1 - 0.006]) k.box(0, y, zf - 0.006, W, 0.012, 0.014, BRASS, "metal");
    cs.ay = (y0 + y1) / 2;
    for (let r = 0; r < rows.length; r++) {
      yield;
      const y = y0 + 0.012 + r * step, ids = rows[r].map(resolvePiece).filter(Boolean); if (!ids.length) continue;
      if (r) k.box(0, y - 0.005, 0, W - 0.01, 0.01, WALL_D - 0.05, 0xdfeaec, "gloss");
      k.box(0, y + step - 0.026, zf - 0.04, W - 0.05, 0.008, 0.016, 0xfff2d8, "glow");
      for (let i = 0; i < n; i++) lay(ids[Math.floor(i * ids.length / n)], (i - (n - 1) / 2) * ((W - 0.17) / (n - 1)), y, -0.005, null, [0, 0.16, 0.34][r] || 0);
      cs.props += ids.length;
    }
    const f = k.world(0, zf - 0.004), a = Math.abs(Math.sin(yawA)) > 0.5;
    cs.pane = addPane(S, S.group, f.x, (y0 + y1) / 2, f.z, a ? 0.012 : W - 0.02, WALL_H - 0.02, a ? W - 0.02 : 0.012);
  }

  // ---- build the cases once per store ----------------------------------
  function* buildDisplays(S) {
    const jw = S.jw;
    const group = new THREE.Group();
    group.name = "jewelry-store"; group.visible = false;
    S.group = group;
    (S.root || CBZ.scene).add(group);
    const FY = S.FY;
    const KIT = CBZ.storeFixtureKit;
    const tx = jw.tx, tz = jw.tz;
    const yaw = KIT.yawOf(tx, tz);
    // long side of every case faces the aisle (the counter's tangent, or the
    // side wall it stands along)
    const k = KIT.create({ seen: true });
    const BRASS = 0xc9a44a, few = !!CBZ.isMobileDevice;

    for (let idx = 0; idx < jw.cases.length; idx++) {
      const anchor = jw.cases[idx];
      yield;
      const vault = !!anchor.vault;
      // a case on a side wall faces into the room (anchor.fx, fz: its front)
      const aT = anchor.fx != null ? { x: anchor.fz, z: -anchor.fx } : { x: tx, z: tz };
      const yawA = anchor.fx != null ? KIT.yawOf(aT.x, aT.z) : yaw;
      const gwA = Math.abs(aT.x) * CASE_W + Math.abs(aT.z) * CASE_D, gdA = Math.abs(aT.z) * CASE_W + Math.abs(aT.x) * CASE_D;
      k.frame(anchor.x, 0, anchor.z, yawA);
      const stock = STOCK[anchor.stock != null ? anchor.stock : Math.min(idx, 3)] || STOCK[0], rows = stock.rows || [];
      const cs = { idx, store: S, x: anchor.x, z: anchor.z, ay: FY + DECK + GLASS_H * 0.55, ar: 0.15, tier: anchor.tier | 0, vault,
                   pane: null, pieces: [], smashed: false, charged: false, restockT: 0, props: 1 };
      // one more piece in it: r what it is, lat, y, z in the case
      const lay = function (r, lat, y, z, card, lean) {
        const M = modelOf(r.kind), wp = k.world(lat, z), h = CBZ.hash01 ? CBZ.hash01(anchor.x + lat * 3.1, anchor.z + z * 2.7, 0x3a7) - 0.5 : 0;
        const m = new THREE.Matrix4().compose(_sp.set(wp.x, y, wp.z), _sq.setFromEuler(_se.set(M.watch ? lean != null ? lean : LEAN : 0, yawA + (M.watch ? h * 0.10 : 0), 0, "YXZ")), _ss.setScalar(M.watch ? DISPLAY : 1));
        cs.pieces.push({ name: r.name, label: r.label, value: r.value, drip: r.drip, visualId: r.visualId, kind: r.kind, buyable: !!r.buyable, m: m, at: new THREE.Vector3(wp.x, y + 0.035, wp.z), model: null, card: card || null, taken: false, showpiece: !!r.showpiece });
      };
      if (anchor.wall) { yield* wallCase(S, cs, k, rows, lay, yawA, few); S.cases.push(cs); continue; }
      const W = CASE_W, Dp = CASE_D, BODY = vault ? 0x2c313a : 0x4a3020;
      k.box(0, FY + 0.05, 0, W - 0.06, 0.1, Dp - 0.06, 0x111214);                            // recessed kick
      k.box(0, FY + 0.1 + (DECK - 0.12) / 2, 0, W, DECK - 0.12, Dp, BODY, vault ? "metal" : "solid");
      k.box(0, FY + DECK - 0.1, Dp / 2 + 0.002, W + 0.002, 0.012, 0.004, BRASS, "metal");      // brass inlay
      for (const sx of [-1, 1]) k.box(sx * W / 6, FY + 0.1 + (DECK - 0.26) / 2 + 0.02, Dp / 2 + 0.001, 0.006, DECK - 0.3, 0.003, 0x1a120c);
      for (const sx of [-1, 1]) {                                                            // clerk-side doors
        k.box(sx * W / 4, FY + 0.36, -Dp / 2 - 0.006, W / 2 - 0.03, 0.44, 0.012, vault ? 0x353b45 : 0x46301f, vault ? "metal" : "solid");
        k.cyl(sx * 0.06, FY + 0.5, -Dp / 2 - 0.016, 0.008, 0.008, 0.012, BRASS, "metal", PI / 2);
      }
      k.box(0, FY + DECK - 0.01, 0, W + 0.02, 0.02, Dp + 0.02, BRASS, "metal");               // brass rim
      const lies = rows.length && watchLook(rows[0][0]) ? "watch" : "ring";
      const BED = lies === "watch" && !vault ? 0x2a2c33 : VELVET, deck = FY + DECK + 0.012;
      k.box(0, FY + DECK + 0.006, 0, W - 0.04, 0.012, Dp - 0.04, BED);                        // the bed, rising a step to each row
      // where each row lies (from the front glass back), and the back step what stands on it
      const at = [], rise = 0.026, zf = Dp / 2 - 0.115, zb = vault ? STEP_Z : -Dp / 2 + 0.135, pitch = rows.length ? (zf - zb - (lies === "watch" ? 0 : 0.02)) / rows.length : 0;
      for (let r = 0; r < rows.length; r++) { at.push({ z: zf - r * pitch, y: deck + r * rise }); if (r) { const z1 = zf - (r - 0.5) * pitch, z0 = -Dp / 2 + 0.03; k.box(0, deck + (r - 0.5) * rise, (z0 + z1) / 2, W - 0.06, rise, z1 - z0, BED); } }
      const stepTop = deck + (rows.length ? rows.length * rise : STEP_H), zs1 = rows.length ? zb + pitch / 2 : STEP_Z + STEP_D / 2, zs0 = rows.length ? -Dp / 2 + 0.03 : STEP_Z - STEP_D / 2;
      k.box(0, (deck + stepTop) / 2 + (rows.length > 1 ? (rows.length - 1) * rise / 2 : 0), (zs0 + zs1) / 2, W - (rows.length ? 0.06 : 0.16), rows.length ? rise : STEP_H, zs1 - zs0, BED);
      const gy0 = FY + DECK, gy1 = FY + DECK + GLASS_H;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(sx * (W / 2 - 0.02), (gy0 + gy1) / 2, sz * (Dp / 2 - 0.02), 0.018, GLASS_H, 0.018, BRASS, "metal");
      for (const sz of [-1, 1]) k.box(0, gy1 - 0.008, sz * (Dp / 2 - 0.02), W - 0.04, 0.016, 0.016, BRASS, "metal");
      for (const sx of [-1, 1]) k.box(sx * (W / 2 - 0.02), gy1 - 0.008, 0, 0.016, 0.016, Dp - 0.04, BRASS, "metal");
      let props = 1;
      if (!vault) {
        k.box(0, gy1 - 0.019, Dp / 2 - 0.03, W - 0.12, 0.006, 0.014, 0xfff2d8, "glow");       // LED strip, inside the front rail
        props++;
      } else {
        k.cyl(0, gy1 - 0.014, STEP_Z, 0.005, 0.005, W - 0.06, BRASS, "metal", 0, 0, PI / 2);  // the pin-spot rod
        props++;
      }
      const pane = addPane(S, group, anchor.x, FY + DECK + GLASS_H / 2, anchor.z, gwA - 0.04, GLASS_H, gdA - 0.04);
      // keep the body solid for walkers
      const col = { minX: anchor.x - gwA / 2 - 0.04, maxX: anchor.x + gwA / 2 + 0.04,
                    minZ: anchor.z - gdA / 2 - 0.04, maxZ: anchor.z + gdA / 2 + 0.04, y0: FY - 0.1, y1: FY + DECK + GLASS_H };
      SF().wall(S, col);

      cs.pane = pane;
      for (let r = 0; r < rows.length; r++) {
        yield;
        const ids = rows[r].map(resolvePiece).filter(Boolean), n = lies === "watch" ? few ? 7 : 10 : few ? 9 : 14; if (!ids.length) continue;
        for (let i = 0; i < n; i++) {
          const it = ids[Math.floor(i * ids.length / n)], lat = (i - (n - 1) / 2) * ((W - 0.19) / (n - 1)), mt = buildMount(k, it.kind, lat, at[r].y, at[r].z);
          lay(it, lat, mt.y, mt.z);
        }
        // the maker's name in front of his watches, a small brass plate each
        if (lies === "watch") for (let i = 0; i < ids.length; i++) { const x = ((i + 0.5) / ids.length - 0.5) * (W - 0.12); k.box(x, at[r].y + 0.005, at[r].z + 0.055, 0.085, 0.01, 0.006, BRASS, "metal", -0.5); }
        props += ids.length;
      }
      const stands = (stock.back || []).map(resolvePiece).filter(Boolean);
      for (let i = 0; i < stands.length; i++) {
        const r = stands[i]; yield;
        const lat = (i - (stands.length - 1) / 2) * ((W - 0.4) / Math.max(stands.length - 1, 1)), mt = buildMount(k, r.kind, lat, stepTop, vault ? STEP_Z : zb - 0.01); props++;
        if (vault) {                                                                          // one pin-spot per jackpot piece
          k.cyl(lat, gy1 - 0.028, STEP_Z, 0.016, 0.012, 0.018, 0x2a2d31, "metal");
          k.cyl(lat, gy1 - 0.038, STEP_Z, 0.01, 0.01, 0.002, 0xfff2d8, "glow");
          props++;
        }
        let card = null;
        if (vault) { card = KIT.tentCard(); const cp = k.world(lat, Dp / 2 - 0.08); card.position.set(cp.x, deck, cp.z); card.rotation.y = yawA; group.add(card); props++; }
        lay(r, lat, mt.y, mt.z, card);
      }
      cs.props = props;
      S.cases.push(cs);
    }
    yield;
    standStock(S);
    yield* k.buildSteps(group);
    dressCounter(S, group, FY);
    yield;
    if (S.kind === "city" && CBZ.interiorTrackFixture) CBZ.interiorTrackFixture("jewelry-store", S.lot.building, group);
  }

  // ---- piece/case state ------------------------------------------------------
  function setTaken(p, on) {
    p.taken = !!on; p.held = false;
    if (p.model) { if (p.model.parent) p.model.parent.remove(p.model); p.model = null; }        // (its shapes are the kind's own)
    if (p.set) syncStock(p.set);
    if (p.card) p.card.visible = !on;
  }
  function piecesLeft(cs) { let n = 0; for (const p of cs.pieces) if (!p.taken) n++; return n; }
  function caseEmptied(cs) { cs.restockT = RESTOCK * (0.9 + Math.random() * 0.3); }
  function restock(cs) {
    if (cs.job) { cs.job.off(); cs.job = null; }
    cs.restockT = 0; cs.smashed = cs.charged = cs._taking = false;
    mendPane(cs.store, cs);
    for (const p of cs.pieces) {
      // the $5M showpiece only SOMETIMES returns — scarcity keeps it a jackpot
      if (p.showpiece && Math.random() > RING_RESTOCK_ODDS) { setTaken(p, true); continue; }
      setTaken(p, false);
    }
  }

  // ---- the ALARM + the charge (the normal wanted flow) -----------------------
  function startAlarm(S, cs) {
    if (S.alarmT <= 0 && CBZ.sfxAt) CBZ.sfxAt("shopalarm", cs && cs.x != null ? cs.x : CBZ.player.pos.x, cs && cs.z != null ? cs.z : CBZ.player.pos.z);
    S.alarmT = ALARM_TIME;
    chargeCase(S, cs, 140, "burglary");
    if (S.clerk && S.clerk.sees(cs.x, cs.z)) S.clerk.say("thief");
  }
  function chargeCase(S, cs, sev, type) {
    if (cs.charged) return;
    const P = CBZ.player;
    // only YOUR hit gets charged to you — a stray firefight or runaway car
    // popping a case from across the map shouldn't frame the player.
    if (!P || Math.hypot(P.pos.x - cs.x, P.pos.z - cs.z) > 30) return;
    cs.charged = true;
    const eye = !!(S.clerk && S.clerk.sees(P.pos.x, P.pos.z));
    if (CBZ.cityCrime) CBZ.cityCrime(sev, { type, x: cs.x, z: cs.z, instant: eye });
    // he saw it: out from behind the counter to stand in the doorway
    if (eye && S.clerk.confront) S.clerk.confront();
  }

  // ---- the CLERK's eyes ---------------------------------------------------------
  function clerkSees(S, x, z) { return !!(S.clerk && S.clerk.sees(x, z)); }
  function clerkAlive(S) { return !!(S.clerk && S.clerk.alive()); }
  function isNight() { return (CBZ.nightAmount || 0) >= NIGHT_MIN; }
  function pryEligible(cs) {
    const S = cs.store;
    return !cs.smashed && (!cs.pane || !cs.pane.shattered) && piecesLeft(cs) > 0 && isNight() && !clerkSees(S, cs.x, cs.z);
  }

  // ---- BUY: pay the clerk, the piece goes on your body ------------------------
  function buyTarget(cs) {
    const S = cs.store;
    if (!clerkAlive(S) || (cs.pane && cs.pane.shattered)) return null;
    const q = aimed(cs); if (q && q.buyable) return q;
    for (const p of cs.pieces) if (!p.taken && p.buyable) return p;
    return null;
  }
  // the piece of a case nearest his line of sight
  const _ae = new THREE.Vector3(), _ad = new THREE.Vector3(), _ap = new THREE.Vector3();
  function aimed(cs) {
    const cam = CBZ.camera, P = CBZ.player; if (!P) return null;
    if (cam && cam.getWorldDirection) { cam.getWorldPosition(_ae); cam.getWorldDirection(_ad); } else { const yaw = CBZ.cam ? CBZ.cam.yaw : 0; _ae.set(P.pos.x, P.pos.y + 1.6, P.pos.z); _ad.set(-Math.sin(yaw), -0.6, -Math.cos(yaw)).normalize(); }
    let best = null, bd = -2;
    for (const p of cs.pieces) { if (p.taken) continue; const d = _ap.copy(p.at).sub(_ae).normalize().dot(_ad); if (d > bd) { bd = d; best = p; } }
    return best;
  }
  function askingPrice(p) {
    return p.buyable ? econ()?.buyPrice?.(p.name) || p.value : p.value;
  }
  function affordPrice() { return (CBZ.game.cash || 0) + (CBZ.game.cityBank || 0); }
  function chargeCashThenBank(price) {
    let owe = price;
    const fromCash = Math.min(CBZ.game.cash || 0, owe); CBZ.game.cash = (CBZ.game.cash || 0) - fromCash; owe -= fromCash;
    if (owe > 0) CBZ.game.cityBank = (CBZ.game.cityBank || 0) - owe;
  }
  function buyPiece(cs, p) {
    if (!p || p.taken || !p.buyable || cs.store.dead || cs.store.pry || cs._taking ||
        cs.pane?.shattered || !clerkAlive(cs.store)) return false;
    const e = econ(); if (!e) return false;
    const price = askingPrice(p);
    if (affordPrice() < price) return false;
    chargeCashThenBank(price);
    // the REAL econ item: an owned, PAWNABLE asset bling.js renders by ownership
    e.add(p.name, 1);
    if (p.visualId && CBZ.cityGrantItem) CBZ.cityGrantItem(p.visualId);
    if (CBZ.cityBlingPlayerDirty) CBZ.cityBlingPlayerDirty();   // on your body this frame
    setTaken(p, true);
    if (piecesLeft(cs) === 0) caseEmptied(cs);
    if (CBZ.sfx) CBZ.sfx("coin");
    if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(p.drip >= 20 ? 3 : 1);
    // Commit the purchase only once both halves of the transfer are live.
    CBZ.cityWorldCommit?.();
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return true;
  }

  // ---- LOUD: a smashed case, one piece after another for as long as he stays at it (systems/verbs_pickup.js)
  function scoop(cs) {
    const S = cs.store, P = CBZ.player, V = CBZ.verbs;
    if (!econ() || cs._taking || piecesLeft(cs) === 0) return;
    let at = P.pos, worth = 0;
    cs._taking = true;
    const over = function () {
      cs._taking = false; if (!worth) return;
      if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(worth >= 90000 ? 8 : 3);   // the grab IS the flex
      if (CBZ.cityBlingPlayerDirty) CBZ.cityBlingPlayerDirty();
    };
    const next = function () {
      let p = null, bd = 1e9;                                                              // the one beside the last
      if (!S.dead && cs.pane?.shattered && !P.dead && !P.driving && Math.hypot(P.pos.x - cs.x, P.pos.z - cs.z) < REACH)
        for (const q of cs.pieces) if (!q.taken) { const d = Math.hypot(q.at.x - at.x, q.at.z - at.z); if (d < bd) { bd = d; p = q; } }
      if (!p) return over();
      at = p.at;
      if (!reach(p)) { setTaken(p, true); return next(); }
      const took = function () { worth += grab(cs, p); };
      if (V && V.pickup) V.pickup(P, thing(p, S), { pose: "grip", dur: 0.34, onTaken: took, onDone: function (T) { if (T && T.cancelled) { if (!p.taken) back(p); over(); } else next(); } }); else { took(); next(); }
    };
    next();
  }
  function grab(cs, p) {
    const e = econ(), S = cs.store;
    if (!e || S.dead || p.taken || !stillMine(p)) return 0;
    // grabbing from someone ELSE's broken case is still theft if you weren't
    // already charged for the smash (witnesses decide, as always)
    chargeCase(S, cs, 90, "theft");
    setTaken(p, true);
    e.add(p.name, 1);
    if (CBZ.cityMarkHot) CBZ.cityMarkHot(p.name, 1, S.where);
    if (CBZ.sfx) CBZ.sfx("pickup");
    if (piecesLeft(cs) === 0) caseEmptied(cs);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return p.value;
  }

  // with others in the room each piece is there once (net/netseen.js goods)
  const goods = function () { return CBZ.net && CBZ.net.goods; };
  const keyOf = function (p) { return p.at.x.toFixed(1) + "," + p.at.y.toFixed(1) + "," + p.at.z.toFixed(1) + "," + p.name; };
  function reach(p) { return !goods() || goods().reach("jewel", keyOf(p)); }
  function stillMine(p) { return !goods() || goods().got("jewel", keyOf(p)); }
  function back(p) { if (goods()) goods().back("jewel", keyOf(p)); }
  (CBZ.goodsKinds = CBZ.goodsKinds || {}).jewel = function (k, gone) {
    for (const S of STORES) if (!S.dead) for (const cs of S.cases) for (const p of cs.pieces) if (keyOf(p) === k) {
      if (!!p.taken !== gone) { setTaken(p, gone); if (gone && piecesLeft(cs) === 0) caseEmptied(cs); } return true;
    }
    return false;
  };

  // ---- QUIET: the slow pry ----------------------------------------------------
  function startPry(cs) {
    const P = CBZ.player, S = cs.store;
    S.pry = { cs, t: 0, px: P.pos.x, pz: P.pos.z };
  }
  function cancelPry(S) { S.pry = null; }
  function finishPry(S, cs) {
    S.pry = null;
    const e = econ();
    if (!e) return;
    let best = null;                       // you came for the priciest piece
    for (const p of cs.pieces) if (!p.taken && (!best || p.value > best.value)) best = p;
    if (!best) return;
    if (!reach(best)) { setTaken(best, true); return; }
    if (CBZ.verbs && CBZ.verbs.pickup) {
      CBZ.verbs.pickup(CBZ.player, thing(best, S), { pose: "card", onTaken: function () { pryTaken(S, cs, best); } });
    } else pryTaken(S, cs, best);
  }
  function pryTaken(S, cs, best) {
    const e = econ();
    if (!e || best.taken || !stillMine(best)) return;
    setTaken(best, true);
    e.add(best.name, 1);
    if (CBZ.cityMarkHot) CBZ.cityMarkHot(best.name, 1, S.where);
    if (CBZ.sfx) CBZ.sfx("pickup");
    if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(best.value >= 90000 ? 6 : 2);
    if (piecesLeft(cs) === 0) caseEmptied(cs);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    // every pull risks the clerk turning around mid-lift
    if (clerkAlive(S) && Math.random() < PRY_RISK) startAlarm(S, cs);
  }

  // ---- THE CASES ARE CANDIDATES (city/interactions.js registerFixtures) -----
  function inBounds(S, px, pz) {
    const B = S.jw && S.jw.bounds;
    return !!B && px >= B.minX - 1.5 && px <= B.maxX + 1.5 && pz >= B.minZ - 1.5 && pz <= B.maxZ + 1.5;
  }
  function storeAt(px, pz) {
    for (const S of STORES) if (!S.dead && S.dressed && S.near && inBounds(S, px, pz)) return S;
    return null;
  }
  const loose = (cs) => !!(cs.pane && cs.pane.shattered) && piecesLeft(cs) > 0;
  let fixturesWired = false;
  function wireFixtures() {
    if (fixturesWired || !CBZ.interactions || !CBZ.interactions.registerFixtures) return;
    fixturesWired = true;
    CBZ.interactions.registerFixtures({
      id: "jewel-case", kind: "jewel-case", prio: 9, islands: true, thumb: true,
      list: function (ctx, px, pz) { const S = storeAt(px, pz); return S && !S.pry ? S.cases : null; },
      reach: function () { return REACH; },
      dot: function () { return LOOK_DOT; },
      name: cs => {
        const p = buyTarget(cs);
        return p ? p.label + (affordPrice() < askingPrice(p) ? " " + fmt$(askingPrice(p)) : "") :
          cs.vault ? "Showcase" : "Display case";
      },
      verbs: [
        { id: "jewel-grab", slot: "e", prio: 7, label: "Grab", forceYes: true, canShow: loose, onSelect: scoop },
        { id: "jewel-buy", slot: "e", prio: 6,
          label: (cs) => { const p = buyTarget(cs); return p ? "Buy " + fmt$(askingPrice(p)) : "Buy"; },
          canShow: (cs) => { const p = buyTarget(cs); return !!p && affordPrice() >= askingPrice(p); },
          onSelect: (cs) => { if (!cs.store.pry) { const p = buyTarget(cs); if (p) buyPiece(cs, p); } } },
        { id: "jewel-pry", slot: "e", prio: 5, bad: true, label: "Pry", canShow: pryEligible, onSelect: (cs) => { if (!cs.store.pry) startPry(cs); } },
        // the bat's swing, for a thumb: the glass goes, the alarm follows
        { id: "jewel-smash", prio: 3, bad: true, label: "Smash",
          canShow: (cs) => !(cs.pane && cs.pane.shattered) && piecesLeft(cs) > 0,
          onSelect: (cs) => breakPane(cs.store, cs) },
      ],
    });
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

  // ---- GANG CITY's store --------------------------------------------------------
  function ensureCity() {
    const arena = CBZ.city && CBZ.city.arena;
    if (cityStore && !cityStore.dead) {
      if (!isHostDown(cityStore.lot, cityStore.lot && cityStore.lot.building)) return cityStore;
      disposeStore(cityStore); cityStore = null;
      return null;
    }
    if (!arena || !econ() || !CBZ.cityRegisterGlass) return null;
    let lot = arena.jewelryLot || null;
    if (!(lot && lot.building && lot.building.jewelry)) {
      lot = null;
      const lots = arena.lots || [];
      for (let i = 0; i < lots.length; i++) { const L = lots[i]; if (L && L.building && L.building.jewelry) { lot = L; break; } }
    }
    if (!lot || isHostDown(lot, lot.building)) return null;
    const b = lot.building, K = CBZ.storeFixtureKit;
    const FY = ((b && Array.isArray(b.floorTops) && b.floorTops[0] != null) ? b.floorTops[0] : 0.14) + 0.06;   // the fit-out's finished floor
    cityStore = makeStore({ kind: "city", lot: lot, jw: b.jewelry, C: K ? K.counterOf(lot) : null, FY: FY,
      root: arena.root || CBZ.scene, clerk: SF() ? SF().cityClerk(lot) : null, where: CBZ.cityPlaceKey ? CBZ.cityPlaceKey(lot) : "city",
      inStore: function (x, z) { return inBounds(cityStore, x, z); } });
    // On mobile, defer the 1.7 MB jewelry-case showroom until the player walks
    // within DRESS_R (tickStore calls dress(S) cleanly, and cityJewelryBuy
    // ensures it on demand). Desktop keeps it eager for instant glass showcase.
    if (!CBZ.isMobileDevice) {
      dress(cityStore);
    }
    return cityStore;
  }
  function dress(S, now) {
    if (!S || S.dressed || S.dead || isHostDown(S.lot, S.lot && S.lot.building)) return;
    SF().stand(S, buildDisplays, now);
  }

  /* THE TOWNS' JEWELLERS: the same room (city/towngen.js plans a town
     jeweller with CBZ.shopRoomPlan and stamps lot.building.jewelry as
     city/buildings.js does Gang City's). A store per lot, made when you come
     within reach (its displays dress when you come down the street) and let
     go (its cases, clerk and case glass, CBZ.cityGlassRelease) when you are
     far off again or its town is freed. */
  const TOWN = new Map();
  const TOWN_MAKE_R = 170, TOWN_FREE_R = 230;
  let townScanT = 0, townArena = null;
  function townStores(dt, live) {
    if (!live) { if (TOWN.size) { TOWN.forEach(disposeStore); TOWN.clear(); } return; }
    townScanT -= dt;
    if (townScanT > 0) return;
    townScanT = 0.8;
    const arena = CBZ.city && CBZ.city.arena, P = CBZ.player;
    if (!arena || !P || !econ() || !CBZ.cityRegisterGlass) return;
    if (townArena !== arena) { TOWN.forEach(disposeStore); TOWN.clear(); townArena = arena; }   // a new run: a new city
    TOWN.forEach(function (S, lot) {
      const b = lot.building, gone = !b || !b.group || !b.group.parent || isHostDown(lot, b);
      if (!S.dead && !gone && Math.hypot(P.pos.x - lot.cx, P.pos.z - lot.cz) <= TOWN_FREE_R) return;
      if (S.pry) cancelPry(S);
      disposeStore(S);
      TOWN.delete(lot);
    });
    const lots = arena.shopLots || [];
    for (let i = 0; i < lots.length; i++) {
      const L = lots[i];
      if (!L || !L.town || TOWN.has(L) || (cityStore && cityStore.lot === L)) continue;
      const b = L.building;
      if (!b || !b.jewelry || !b.group || !b.group.parent || isHostDown(L, b)) continue;
      if (Math.hypot(P.pos.x - L.cx, P.pos.z - L.cz) > TOWN_MAKE_R) continue;
      try {
        const K = CBZ.storeFixtureKit;
        const FY = ((Array.isArray(b.floorTops) && b.floorTops[0] != null) ? b.floorTops[0] : 0.14) + 0.06;
        const S = makeStore({ kind: "city", lot: L, jw: b.jewelry, C: K ? K.counterOf(L) : null, FY: FY,
          root: arena.root || CBZ.scene, clerk: SF() ? SF().cityClerk(L) : null, where: CBZ.cityPlaceKey ? CBZ.cityPlaceKey(L) : "city",
          inStore: function (x, z) { return inBounds(S, x, z); } });
        TOWN.set(L, S);
      } catch (e) { console.error("[town jeweller]", e); }
    }
  }

  /* ---- THE ISLANDS: a jeweller per building (CBZ.islandVenue "jewelry") ---
     A real jeweller's floor: a row of lit cases down each side wall, long
     side to the aisle, the feature island with the headline watches in the
     middle, the counter across the room, the vault case behind it beside
     the jeweller's post, the office safe in the back room. The rest (the
     dark panelling and the mirrors, the carpet, the pin-spots, the seats by
     the window, the name) is city/shopfloor.js dressShop. */
  // (the island fit-out is a generator on the island build's slice clock, CBZ.sliceLate)
  /* WHAT A JEWELLER LOCKS AWAY AT NIGHT IS NOT THE TILL. It is his loose stones: a burglar who opens such a safe comes away with
     half a million to a million in them. Fourteen to forty papers at $22,000. */
  function stonesOf(lot) { return 14 + Math.floor((CBZ.hash01 ? CBZ.hash01(lot.cx || 0, lot.cz || 0, 0xd1a) : 0.5) * 27); }
  CBZ.cityJewelStones = stonesOf;
  function lateFit() { return !!(CBZ.sliceLate && CBZ.sliceLate()); }
  function* islandFit(b, lot, job) {
    const F = SF(), IV = CBZ.islandVenue;
    if (!F || !IV || !econ() || !CBZ.islandGlass) return null;
    const P0 = F.plan(b, { backRoom: true });
    if (!P0) return null;
    IV.clear(b, 0);
    const shell = P0.back ? (F.shellSteps ? yield* F.shellSteps(P0, lot, { goods: "boxes", wall: 0x3a2a20, trim: 0x2a1a10, safeGrade: "office", safeOf: 16000, safeStones: stonesOf(lot), safeName: "safe" }) : F.shell(P0, lot, { goods: "boxes", wall: 0x3a2a20, trim: 0x2a1a10, safeGrade: "office", safeOf: 16000, safeStones: stonesOf(lot), safeName: "safe" })) : null;
    if (lateFit()) yield 0;
    const gd = F.gunDescriptor(P0);
    const zone = F.counterZone(P0, gd);
    const C = gd.counter;
    const zFront = C.zL - C.D / 2;                         // the counter's customer face (local z)
    const cases = [], keep = [];
    const caseAt = function (lx, lz, o, along) {
      cases.push(Object.assign(P0.w(lx, lz), o));
      const hx = (along ? CASE_D : CASE_W) / 2 + 0.06, hz = (along ? CASE_W : CASE_D) / 2 + 0.06;
      keep.push({ x0: lx - hx, x1: lx + hx, z0: lz - hz, z1: lz + hz });
    };
    // THE SIDE ROWS: from past the front walk to an aisle short of the counter
    const z0c = P0.z0 + 1.45 + CASE_W / 2, z1c = zFront - 1.0 - CASE_W / 2, step = CASE_W + 0.3;
    const nRow = z1c >= z0c ? Math.min(3, 1 + Math.floor((z1c - z0c) / step)) : 0;
    const roomFor = P0.W - 2 * (0.12 + CASE_D) >= CASE_W + 2.0;
    if (nRow && roomFor) {
      for (const side of [-1, 1]) {
        const lx = side < 0 ? P0.x0 + 0.12 + CASE_D / 2 : P0.x1 - 0.12 - CASE_D / 2;
        const inn = P0.v(-side, 0);
        for (let i = 0; i < nRow; i++) caseAt(lx, z0c + i * step, { tier: 0, stock: [0, 1, 4, 6, 7, 5][i * 2 + (side > 0 ? 1 : 0)], fx: inn.x, fz: inn.z }, true);
      }
      const zMid = Math.min(zFront - 1.3, Math.max(z0c, (z0c + zFront) / 2));
      if (zFront - zMid >= 1.3) caseAt(P0.xc, zMid, { tier: 1, stock: 2 }, false);
    } else {
      // a narrow shop: two retail cases either side of the aisle up front,
      // the feature island between them and the counter
      const zCase = P0.z0 + 3.4;
      const off = Math.max(1.2, Math.min(1.9, P0.W / 2 - 0.75 - CASE_W / 2));
      const zMid = Math.min(zFront - 1.3, Math.max(zCase + 1.7, (zCase + zFront) / 2));
      const edge = off + CASE_W / 2 + 0.7;
      const ax = P0.x0 + edge <= P0.x1 - edge ? Math.max(P0.x0 + edge, Math.min(P0.x1 - edge, 0)) : P0.xc;
      caseAt(ax - off, zCase, { tier: 0, stock: 0 }, false);
      caseAt(ax + off, zCase, { tier: 0, stock: 1 }, false);
      if (zMid <= zFront - 1.0) caseAt(ax, zMid, { tier: 1, stock: 2 }, false);
    }
    caseAt(P0.xc - Math.min(1.6, P0.W / 2 - 0.8), P0.wallFace - 0.62, { tier: 2, vault: true, stock: 3 }, false);
    // HIS WAY TO THE DOOR runs down the shop's aisle, not across its cases:
    // round the counter's end, along the widest clear lane between the
    // cases the fit-out planned (keep), then across the front band
    const route = aisleRoute(P0, zone.route, keep, zFront);
    const clerk = F.postedClerk({ b: b, lot: lot, lx: zone.post.lx, lz: zone.post.lz, face: zone.post.face, armed: null, job: "jeweller", via: route.via, door: route.door });
    // the register in the counter, and the office safe (city/islandmoney.js):
    // in the back room when there is one (the shell put it there)
    F.register(P0, gd, clerk, -C.L / 2 + 0.55, (lot.name || "jeweller") + " register");
    if (!P0.back && IV.safe) {
      try { IV.safe(b, { k: 0, lx: P0.x1 - 0.5, lz: P0.wallFace - 0.55, yaw: -Math.PI / 2, grade: "office", of: 16000, stones: stonesOf(lot), name: "safe" }); }
      catch (e) { console.error("[jeweller safe]", e); }
    }
    const S = makeStore({
      kind: "island", lot: lot, FY: P0.fy, root: CBZ.scene, clerk: clerk, where: F.whereKey(lot.island),
      jw: { name: b.name || null, bounds: P0.room, tx: C.tx, tz: C.tz, inx: C.inx, inz: C.inz, cases: cases },
      C: { x: C.x, z: C.z, w: C.w, d: C.d, top: C.top, tx: C.tx, tz: C.tz },
      inStore: function (x, z) { return P0.inside(x, z, 0.4); },
    });
    if (lateFit()) yield 0;
    if (F.dressShop) { try { if (F.dressShopSteps) yield* F.dressShopSteps(P0, lot, "jewelry", gd, { keep: keep }); else F.dressShop(P0, lot, "jewelry", gd, { keep: keep }); } catch (e) { console.error("[jeweller dress]", e); } }
    return function () { disposeStore(S); if (shell) shell.dispose(); };
  }
  // the clear lane through the cases (building-local), from the counter's end
  // to the front band: of the x's whose column from the front band to the
  // counter misses every case by the most, the one nearest the counter's end
  function aisleRoute(P0, base, keep, zFront) {
    if (!base || !base.via || !base.via.length || !base.door) return base;
    const za = P0.z0 + 1.6, zb = zFront - 0.6;
    let best = null, bs = -1e9;
    const ex = base.via[base.via.length - 1].lx;
    for (let x = P0.x0 + 0.45; x <= P0.x1 - 0.45 + 1e-6; x += 0.1) {
      let clr = 9;
      for (const r of keep) {
        if (r.z1 < za || r.z0 > zb) continue;
        const dx = x < r.x0 ? r.x0 - x : x > r.x1 ? x - r.x1 : -1;
        clr = Math.min(clr, dx);
      }
      if (clr < 0.45) continue;
      const sc = Math.min(clr, 1.2) * 4 - Math.abs(x - ex);
      if (sc > bs) { bs = sc; best = x; }
    }
    if (best == null) return base;
    return { via: base.via.concat([{ lx: best, lz: zb }, { lx: best, lz: za }]), door: base.door };
  }
  if (CBZ.islandVenue && CBZ.islandVenue.on) CBZ.islandVenue.on("jewelry", islandFit);

  // ---- per-frame ---------------------------------------------------------------
  function tickStore(S, dt, live) {
    const P = CBZ.player;
    const down = isHostDown(S.lot, S.lot && S.lot.building);
    if (!live || !P || down) {
      if (S.group && S.group.visible) S.group.visible = false;
      S.near = false; S.pry = null;
      if (down && !S.dead) {
        disposeStore(S);
        if (S === cityStore) cityStore = null;
        if (S.lot && TOWN.get(S.lot) === S) TOWN.delete(S.lot);
      }
      return;
    }
    const dx = P.pos.x - S.cx, dz = P.pos.z - S.cz, d2 = dx * dx + dz * dz;
    const far = SF().range(S);
    if (!S.dressed && far) dress(S);
    for (const cs of S.cases) {
      // someone (you, a bullet, a bumper) just broke this case's glass → ALARM.
      if (cs.pane && cs.pane.shattered && !cs.smashed) { cs.smashed = true; startAlarm(S, cs); }
      // a full city re-glaze (new run) restored the pane under us → fresh store
      if (cs.smashed && cs.pane && !cs.pane.shattered) restock(cs);
      if (cs.restockT > 0) {
        cs.restockT -= dt;
        // new glass and new stock only where nobody sees the case (core/sight.js)
        if (cs.restockT <= 0) { if (!CBZ.unseen) restock(cs); else if (!cs.job) { const j = CBZ.unseen({ x: cs.x, z: cs.z, y: S.FY, r: 0.8, h: 2.2 }, function () { if (!S.dead) restock(cs); }); if (!j.done) cs.job = j; } }
      }
    }
    if (S.alarmT > 0) S.alarmT -= dt;
    const near = S.dressed && far > 1;
    if (S.group && S.group.visible !== near) S.group.visible = near;
    S.near = near;
    if (near && (S.closeT = (S.closeT || 0) - dt) <= 0) { S.closeT = 0.1; const V = CBZ.sight && CBZ.sight(); if (V) closer(S, _sp.set(V.x, V.y, V.z)); }
    const inside = S.inStore(P.pos.x, P.pos.z);
    if (S.clerk && S.clerk.look) S.clerk.look(inside ? P.pos.x : null, P.pos.z);
    if (S.clerk) S.clerk.tick(dt);
    // the thief gone from his shop: back behind the counter
    if (S.clerk && S.clerk.out && S.clerk.out() && !inside) { S.outT = (S.outT || 0) + dt; if (S.outT > 6) { S.outT = 0; S.clerk.standDown(); } }
    else S.outT = 0;
    if (!near || g.state !== "playing" || P.dead || P.driving || CBZ.cityMenuOpen) { cancelPry(S); return; }
    // a live pry: stand still, stay close, and the case must stay intact
    if (S.pry) {
      const pr = S.pry, cs = pr.cs;
      const moved = Math.hypot(P.pos.x - pr.px, P.pos.z - pr.pz) > 0.5;
      const away = Math.hypot(P.pos.x - cs.x, P.pos.z - cs.z) > REACH + 0.8;
      if (moved || away || (cs.pane && cs.pane.shattered) || piecesLeft(cs) === 0) cancelPry(S);
      else {
        pr.t += dt;
        // the readout is a hairline on the case lid, not a "Prying... N%" line
        if (CBZ.workLine) CBZ.workLine("jewel-pry", { x: cs.x, y: P.pos.y + 1.25, z: cs.z }, pr.t / PRY_TIME);
        if (pr.t >= PRY_TIME) finishPry(S, cs);
      }
    }
  }
  SF().part(STORES, dress, function () { townScanT = 0; townStores(0, true); });
  CBZ.onUpdate(38, function (dt) {
    const econMode = !!g && (CBZ.economyMode ? CBZ.economyMode(g.mode) : g.mode === "city");
    const cityLive = econMode && !!(CBZ.cityArenaLive ? CBZ.cityArenaLive() : (g.mode === "city"));
    if (cityLive) ensureCity();
    townStores(dt, cityLive);
    if (econMode) wireFixtures();
    for (let i = STORES.length - 1; i >= 0; i--) {
      const S = STORES[i];
      tickStore(S, dt, S.kind === "city" ? cityLive : (econMode && g.mode !== "city"));
    }
  });
  if (CBZ.onBuildingDown) CBZ.onBuildingDown(function (lot, b, realB) {
    for (let i = STORES.length - 1; i >= 0; i--) {
      const S = STORES[i];
      if (!matchStoreHost(S, lot, b, realB)) continue;
      if (S.pry) cancelPry(S);
      disposeStore(S);
      if (S === cityStore) cityStore = null;
      if (S.lot && TOWN.get(S.lot) === S) TOWN.delete(S.lot);
    }
  });

  // a MELEE swing (fists/bat/knife — no gun drawn) on the case you're facing
  // smashes its glass: bullets already break it, this gives the swing the same
  // payoff. A clerk-watched case you can BUY from takes the click as a sale.
  addEventListener("mousedown", function (e) {
    if (e.button !== 0 || !g || g.state !== "playing" || !(CBZ.economyMode ? CBZ.economyMode(g.mode) : g.mode === "city")) return;
    if (CBZ.cityMenuOpen || !CBZ.player || CBZ.player.driving || CBZ.player.dead) return;
    if (CBZ.cityHasGun && CBZ.cityHasGun()) return;        // gunfire path handles glass itself
    const cur = CBZ.interactions && CBZ.interactions.currentCand ? CBZ.interactions.currentCand() : null;
    const cs = cur && cur.kind === "jewel-case" ? cur.t : null;
    if (!cs || !cs.store || (cs.pane && cs.pane.shattered)) return;
    if (buyTarget(cs) && clerkSees(cs.store, cs.x, cs.z)) { const p = buyTarget(cs); if (p && !cs.store.pry) buyPiece(cs, p); return; }
    breakPane(cs.store, cs);
  });

  // ---- public hooks (headless/harness handles, gunstore-style) ----------------
  // (and over the counter: city/shops.js)
  (CBZ.counterGoods = CBZ.counterGoods || []).push(function (lot) {
    if (!lot || lot.kind !== "jewelry" || !CBZ.cityJewelryLive(lot)) return null; const S = TOWN.get(lot) || ensureCity(), L = []; if (!S || !S.cases || S.pry || !clerkAlive(S)) return null;
    for (const cs of S.cases) if (!(cs.pane && cs.pane.shattered)) for (const p of cs.pieces) if (!p.taken && p.buyable) L.push({ name: p.name, price: askingPrice(p), sell: function () { return buyPiece(cs, p); } });
    return L;
  });
  CBZ.cityJewelryLive = function (lot) {
    if (!g || g.mode !== "city") return false;
    if (lot && TOWN.has(lot)) return !TOWN.get(lot).dead;
    const S = ensureCity();
    return !!(S && (!lot || lot === S.lot));
  };
  CBZ.cityJewelryLot = function () { return (cityStore && cityStore.lot) || null; };
  CBZ.cityJewelryBuy = function (idOrLabel) {
    const S = ensureCity();
    if (!S) return false;
    if (!S.dressed) dress(S, true);
    for (const cs of S.cases) for (const p of cs.pieces) {
      if (p.taken || !p.buyable) continue;
      if (p.visualId === idOrLabel || p.label === idOrLabel || p.name === idOrLabel) return buyPiece(cs, p);
    }
    return false;
  };
  CBZ.cityJewelrySmash = function (i) {
    const S = ensureCity();
    const cs = S && S.cases[i | 0];
    if (!cs || (cs.pane && cs.pane.shattered)) return false;
    breakPane(S, cs);
    return true;
  };
  CBZ.cityJewelryScoop = function (i) {
    const S = ensureCity();
    const cs = S && S.cases[i | 0];
    if (!cs || !(cs.pane && cs.pane.shattered) || piecesLeft(cs) === 0) return false;
    scoop(cs);
    return true;
  };
  function stateOf(S) {
    return {
      kind: S.kind, name: (S.jw && S.jw.name) || null, alarm: S.alarmT > 0, clerkAlive: clerkAlive(S),
      cases: S.cases.map((cs) => ({ tier: cs.tier, vault: !!cs.vault, x: cs.x, z: cs.z,
        smashed: !!(cs.pane && cs.pane.shattered), left: piecesLeft(cs), restockT: cs.restockT,
        pieces: cs.pieces.map((p) => ({ name: p.name, label: p.label, value: askingPrice(p), drip: p.drip,
          visualId: p.visualId, buyable: !!p.buyable, taken: !!p.taken })) })),
    };
  }
  CBZ.cityJewelryState = function () { return cityStore && cityStore.dressed ? stateOf(cityStore) : null; };
  CBZ.jewelryStores = function () { return STORES.map(stateOf); };
  // EXPORT ONLY (a gate/probe calls this): what each case actually STANDS,
  // plus the group's real mesh count (the showroom's perf ceiling).
  CBZ.cityJewelryDressAudit = function () {
    const S = cityStore;
    if (!S || !S.dressed) return null;
    let meshes = 0, sprites = 0;
    if (S.group) S.group.traverse(function (o) { if (o.isMesh) meshes++; else if (o.isSprite) sprites++; });
    let panes = 0, cards = 0;
    S.cases.forEach(function (cs) {
      if (cs.pane) panes++;
      cs.pieces.forEach(function (p) { if (p.card) cards++; });
    });
    return {
      meshes: meshes, sprites: sprites, cards: cards,
      cases: S.cases.map(function (cs) { return { tier: cs.tier, vault: !!cs.vault, pieces: cs.pieces.length, props: cs.props | 0 }; }),
      theft: { panes: panes, cases: S.cases.length, clerkAlive: clerkAlive(S) },
    };
  };
})();
