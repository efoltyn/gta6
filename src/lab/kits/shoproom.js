/* lab kit "shoproom": ONE SHOP, INSIDE. A real shell (cityMakeBuilding), the
   counter where the city puts it, the eager dresser (cityFurnishInterior), the
   shelving (storeGoodsMount) and the walk-in fit-out (fitoutBuildNow), so a
   trade's room can be looked at from the door without booting the game.

   lab.html?kit=shoproom&shop=food&name=DOCKSIDE%20CHOWDER&size=16x14&town=1
     shop     the lot's kind (food, bar, store, hardware, barber, gym, gas ...)
     name     the sign over the door (the trade is read off it where the kind
              covers several)
     size     WxD of the shell in metres (door on the +z face, W along it)
     storeys  default 1
     town     1 = declared as a town's shop

     rooms    several at once, 60 m apart along x: kind:SIGN:WxD:town:storeys:facade;kind:SIGN...

   Cameras: at:x,y,z:lx,ly,lz in the shell's own frame, floor about 0.2; the
   street door is in the middle of the +z wall, or doort metres from it.
   probe(): the fit-out's draws and triangles, its colliders, and whether a
   body gets from the street door to the counter between them. */
(function () {
  function W0(e) { if (window.console) console.warn("[shoproom]", e && e.stack || e); }
  function room(root, ox, P) {
    const m = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(String(P.size || "16x14"));
    const w = m ? +m[1] : 16, d = m ? +m[2] : 14, kind = P.shop || "food", name = P.name || "THE SHOP", storeys = +P.storeys || 1, town = String(P.town) === "1";
    const had = new Set(CBZ.colliders || []);
    const b = CBZ.cityMakeBuilding(root, ox, 0, w, d, storeys, 0x8a5a48, 1, { retail: true, storefront: true, facade: "shop", district: "commercial", doorT: +P.doort || 0, dress: P.style ? { style: P.style } : null });
    const door = { nx: 0, nz: -1 };
    // the valuables trades stand on their own room plan, as city/towngen.js stands them (the rest of their room is their own file's)
    let RP = null;
    const TD = CBZ.shopTradeOf ? CBZ.shopTradeOf(kind, name) : null, own = TD && (TD.shelved || (TD.stock && !TD.stock.length));        // (as city/towngen.js: no room plan for these)
    if ({ guns: 1, pawn: 1, clothing: 1, jewelry: 1, security: 1 }[kind] && !own && CBZ.shopRoomPlan && CBZ.shopPlans) {
      b.townShop = true; if (kind === "security") b.secVariant = /sheriff|marshal|police/i.test(name) ? "sheriff" : /security/i.test(name) ? "firm" : "office";
      RP = CBZ.shopRoomPlan(b, kind);
    }
    let K = { ccx: 0, ccz: -(d / 2 - 2.8), cw: Math.min(w - 2, 4.5), cd: 0.8 };
    if (RP) K = { ccx: RP.counterBox.ccx, ccz: RP.counterBox.ccz, cw: RP.counterBox.cw, cd: RP.counterBox.cd };
    else if (CBZ.cityFitCounter) K = CBZ.cityFitCounter(b, 0, K.ccx, K.ccz, K.cw, K.cd);
    // the estate agent's: its plan, then its own dresser (city/realtor_office.js), called by cityFurnishInterior
    if (kind === "realtor" && CBZ.realtorOffice && CBZ.realtorPlan) { const q = CBZ.realtorPlan(b); if (q) K = q.counterBox; }
    const lot = { cx: ox, cz: 0, w: w, d: d, kind: kind, town: town ? "Lab" : null };
    lot.building = Object.assign({}, b, { shop: { kind: kind, name: name }, name: name, group: b.group, door: { x: ox, z: d / 2 }, vendorSpot: { x: ox + K.ccx, z: K.ccz - 1.2, face: 0 } });
    if (RP) {
      b.shopPlan = lot.building.shopPlan = RP;
      if (kind !== "guns") CBZ.shopPlans.walls(b, RP);
      CBZ.shopPlans.backOfHouse(b, RP);
      if (kind === "guns") lot.building.gunstore = RP.descriptor(ox, 0, name);
      if (kind === "jewelry") lot.building.jewelry = CBZ.shopPlans.jewelry(RP, ox, 0, name);
    }
    const civ = CBZ.civicRoomPlan ? CBZ.civicRoomPlan(b, kind) : null;
    if (civ) b._civicRoom = lot.building._civicRoom = civ;
    if (!civ && kind !== "bank" && kind !== "guns" && kind !== "realtor") b.lbox(K.ccx, 0.6, K.ccz, K.cw, 1.2, K.cd, 0x6b4a2a, { solid: true });
    if (CBZ.cityFurnishInterior) CBZ.cityFurnishInterior(b, kind, door);
    for (const q of (CBZ.furnishLater || []).splice(0)) while (!q.next().done) { /* what the city furnishes in parts as one walks up, all at once */ }
    // a downtown shop whose room is one of several in its building (city/downtown_rooms.js): its shelves stand in that room
    if (civ && civ.onLot) { civ.onLot(lot, b); const shim = lot.building.goodsShim, s = shim && CBZ.storeGoodsMount && CBZ.storeGoodsMount(shim); if (s && s.plan) { CBZ.storeGoodsBuildNow(s.plan); b._goods = s.plan; } }
    if (CBZ.storeGoodsMount && !civ) { b.counterLocal = lot.building.counterLocal = { x: K.ccx, z: K.ccz, w: K.cw, d: K.cd }; const s = CBZ.storeGoodsMount(lot); if (s && s.plan) { CBZ.storeGoodsBuildNow(s.plan); b._goods = s.plan; } }
    CBZ.fitoutDeclare(b, 0, civ ? "civicroom" : "shop", CBZ.interiorFloorRoom ? CBZ.interiorFloorRoom(b, 0) : null,
      { kind: kind, name: name, town: town, counter: { x: K.ccx, z: K.ccz, w: K.cw, d: K.cd }, door: b.localDoor, flags: { retail: true } });
    const site = CBZ.fitoutSiteOf(b); if (site) site.lot = lot;
    if (kind === "casino" && CBZ.dressCasino) try { CBZ.dressCasino(root, lot); } catch (e) { W0(e); }
    const live = CBZ.fitoutBuildNow(b, 0);
    // the rooms their own files dress
    try {
      if (kind === "bank" && CBZ.cityBankDress) CBZ.cityBankDress(lot);
      const club = kind === "bar" && /VELVET/i.test(name), chop = kind === "chop";
      if (club) CBZ.game.state = "playing";
      if (club) lot.building.club = { name: name, door: { x: ox, z: d / 2 - 1.2, nx: 0, nz: -1 }, bouncerSpot: { x: ox + 1.4, z: d / 2 + 2, face: 0 }, insideSpot: { x: ox, z: d / 2 - 3.2 }, ropePost: { x: ox, z: d / 2 + 2 }, queue: [], tangent: { x: 1, z: 0 }, normal: { x: 0, z: 1 } };
      if ((RP && kind !== "security") || (CBZ.clothingWalkIn && CBZ.clothingWalkIn(lot)) || kind === "bank" || kind === "casino" || club || chop) {
        CBZ.city = CBZ.city || {}; CBZ.city.arena = { root: root, lots: [lot], shopLots: [lot], homeLots: [], clubLot: club ? lot : null, chopShop: chop ? lot : null }; lot.town = "Lab";
        CBZ.player = CBZ.player || {}; CBZ.player.pos = Object.assign(CBZ.player.pos || {}, { x: ox, y: 0.2, z: d / 2 - 2 }); CBZ.cityArenaLive = function () { return true; }; CBZ.now = (CBZ.now || 0) + 5000;
        CBZ.inPieces = null; const hooks = (CBZ.updaters || []).slice();        // (nothing here is spread over frames)
        for (let k = 0; k < 12; k++) for (const h of hooks) { try { h.fn(0.5); } catch (e) { if (!h._said) { h._said = 1; W0(e); } } }
      }
    } catch (e) { W0(e); }
    // the lab has no canopy of its own sky inside: what the painted panes hide is not wanted here
    if (CBZ.cityInteriorGlowClear) try { CBZ.cityInteriorGlowClear(ox - w, ox + w, 0, 5, -d, d, true, true, null); } catch (e) {}
    return { live: live, b: b, K: K, civ: civ, name: name, had: had };
  }
  function probe(R) {
    const L = R.live, b = R.b, K = R.K;
    if (!L || !L.group) return { ok: false, summary: R.name + ": no fit-out: " + JSON.stringify(CBZ.fitoutAudit().stats) };
    let tris = 0, draws = 0; const by = {};
    L.group.traverse(function (o) {
      if (!o.isMesh || !o.geometry) return;
      const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
      draws++; tris += n; by[(o.material && o.material.name || "?").replace("fitout:", "")] = Math.round(n);
    });
    // the walk from the door, wherever along the front it is, to the till, which stands 0.7 left of the counter's middle: a body
    // 0.7 m wide finds its way over a grid of 0.2 m between everything solid at its height
    const ox = b.ox || 0, blocked = [], S = 0.2, hx = b.w / 2 - 0.6, hz = b.d / 2 - 0.6, nx = Math.floor(2 * hx / S), nz = Math.floor(2 * hz / S), dl = b.localDoor || { x: 0 };
    if (!R.civ) {
      const solid = L.cols.concat((CBZ.colliders || []).filter(function (c) { return !R.had.has(c) && c.minX > ox - hx && c.maxX < ox + hx && c.minZ > -hz && c.maxZ < hz; })).filter(function (c) { return (c.y1 == null || c.y1 > 0.5) && (c.y0 == null || c.y0 < 1.6); });
      const shut = function (x, z) { return solid.some(function (c) { return x + 0.35 > c.minX - ox && x - 0.35 < c.maxX - ox && z + 0.35 > c.minZ && z - 0.35 < c.maxZ; }); };
      const cell = function (x, z) { return [Math.max(0, Math.min(nx, Math.round((x + hx) / S))), Math.max(0, Math.min(nz, Math.round((z + hz) / S)))]; }, seen = new Uint8Array((nx + 1) * (nz + 1));
      const a = cell(dl.x, b.d / 2 - 1), tx = K.ccx - 0.7, tz = K.ccz + K.cd / 2 + 0.6, Q = [a]; let best = 1e9, at = null; seen[a[1] * (nx + 1) + a[0]] = 1;
      if (shut(dl.x, b.d / 2 - 1)) blocked.push("inside the door by " + JSON.stringify(solid.filter(function (c) { return dl.x + 0.35 > c.minX - ox && dl.x - 0.35 < c.maxX - ox && b.d / 2 - 0.65 > c.minZ && b.d / 2 - 1.35 < c.maxZ; }).map(function (c) { return [c.minX - ox, c.maxX - ox, c.minZ, c.maxZ, c.y0, c.y1].map(function (v) { return v == null ? v : +v.toFixed(2); }); }))); else while (Q.length) {
        const c = Q.shift(), x = c[0] * S - hx, z = c[1] * S - hz, dd = Math.hypot(x - tx, z - tz); if (dd < best) { best = dd; at = [+x.toFixed(1), +z.toFixed(1)]; } if (dd < 0.6) break;
        for (const e of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = c[0] + e[0], v = c[1] + e[1], k = v * (nx + 1) + u; if (u < 0 || v < 0 || u > nx || v > nz || seen[k]) continue; seen[k] = 1; if (!shut(u * S - hx, v * S - hz)) Q.push([u, v]); }
      }
      if (!blocked.length && best > 1) blocked.push("no nearer to the till than " + best.toFixed(1) + " m, at " + at);
    }
    const st = CBZ.fitoutAudit().stats;
    return { ok: !st.errors && !blocked.length, summary: R.name + " " + b.w + "x" + b.d + " fit " + Math.round(tris) + " tris, " + draws + " draws, " + (b._goods ? b._goods.units + " goods of " + Math.round(b._goods.tris) + " tris, " : "") + L.cols.length + " colliders" +
      (blocked.length ? ", WALK BLOCKED at " + JSON.stringify(blocked.slice(0, 4)) : R.civ ? "" : ", walk clear") + (st.errors ? ", PLAN ERROR " + st.lastError : ""), data: by };
  }
CBZ.lab.kit("shoproom", {
  about: "one shop's room fitted out (kind + sign), photographed from inside; probe = draws, triangles, clear walk to the counter",
  uses: [],
  files: ["src/city/facade_openings.js", "src/city/buildings.js", "src/city/facade_kit.js", "src/city/facades/*.js",
    "src/systems/spatialgrid.js", "src/city/westernwear.js", "src/city/economy.js", "src/city/trades.js", "src/city/itemicons.js", "src/city/itemassets.js", "src/city/storegoods.js",
    "src/city/interior_programs.js", "src/systems/pushables.js", "src/city/screens.js", "src/city/office_kit.js", "src/city/rec_kit.js", "src/city/furniture.js", "src/city/propuse.js", "src/city/television.js",
    "src/city/fitout.js", "src/city/fitout_work.js", "src/city/fitout_trades.js", "src/city/fitout_rooms.js", "src/city/shopfloor.js", "src/city/gunstore.js", "src/city/shopplans.js",
    "src/city/civic_rooms.js", "src/city/civic_upper.js", "src/city/downtown_rooms.js",
    "src/city/casino.js", "src/city/club.js", "src/city/modshop.js", "src/city/chopshop.js", "src/city/bank.js", "src/city/bank_fitout.js", "src/city/outfits.js", "src/entities/wornkit.js", "src/entities/footwear.js", "src/city/hungclothes.js", "src/city/clothingstore.js", "src/city/jewelry.js", "src/city/pawnshop.js", "src/city/realtor_office.js", "src/city/homephoto.js",
    "src/entities/shoepack.js", "src/entities/eyewear.js", "src/entities/jewelry_kit.js", "src/entities/watch.js"],
  depth: 1,
  duration: 0.1,
  setup: async function (W, P) {
    if (CBZ.shoepack) await new Promise(function (f) { CBZ.shoepack.whenReady(f); });          // (the shoes on its shelves are scans)
    if (CBZ.wristwatch) await new Promise(function (f) { CBZ.wristwatch.whenSheet(f); });
    const root = new window.THREE.Group(); W.scene.add(root); W._room = root;
    W.scene.onBeforeRender = function (r, s, cam) { if (!cam || !cam.isPerspectiveCamera) return; if (CBZ.storeGoodsNearer) CBZ.storeGoodsNearer(cam.position); if (CBZ.cityJewelryNearer) CBZ.cityJewelryNearer(cam.position); s.updateMatrixWorld(); };
    CBZ.game = CBZ.game || {}; CBZ.game.mode = "city";
    // rooms=kind:NAME:WxD[:town];...  each 60 m along x from the last; or the one room of shop, name, size, town
    const list = P.rooms ? String(P.rooms).split(";").filter(Boolean).map(function (r) { const q = r.split(":"); return { shop: q[0], name: q[1], size: q[2], town: q[3], storeys: q[4], style: q[5], doort: P.doort }; })
      : [{ shop: P.shop, name: P.name, size: P.size, town: P.town, storeys: P.storeys, style: P.style }];
    W._rooms = list.map(function (r, i) { return room(root, i * 60, r); });
    if (CBZ.cityFlushPools) CBZ.cityFlushPools();
  },
  frame: function (W) { return [W._room]; },
  probe: function (W) {
    const all = W._rooms.map(probe), bad = all.filter(function (r) { return !r.ok; });
    return { ok: !bad.length, summary: all.map(function (r) { return r.summary; }).join("\n      "), data: all.length === 1 ? all[0].data : null };
  },
});
})();
