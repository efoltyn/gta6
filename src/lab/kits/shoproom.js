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

   Cameras: at:x,y,z:lx,ly,lz in the shell's own frame, floor about 0.2; the
   street door is in the middle of the +z wall.
   probe(): the fit-out's draws and triangles, its colliders, and whether a
   1.2 m wide walk from the street door to the counter is clear of them. */
CBZ.lab.kit("shoproom", {
  about: "one shop's room fitted out (kind + sign), photographed from inside; probe = draws, triangles, clear walk to the counter",
  uses: [],
  files: ["src/city/facade_openings.js", "src/city/buildings.js", "src/city/facade_kit.js", "src/city/facades/*.js",
    "src/city/economy.js", "src/city/trades.js", "src/city/itemicons.js", "src/city/itemassets.js", "src/city/storegoods.js",
    "src/city/interior_programs.js", "src/city/furniture.js", "src/city/propuse.js", "src/city/television.js",
    "src/city/fitout.js", "src/city/fitout_work.js", "src/city/fitout_trades.js", "src/city/fitout_rooms.js", "src/city/shopfloor.js", "src/city/gunstore.js", "src/city/shopplans.js",
    "src/city/civic_rooms.js"],
  depth: 1,
  duration: 0.1,
  setup: function (W, P) {
    const THREE = window.THREE;
    const m = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(String(P.size || "16x14"));
    const w = m ? +m[1] : 16, d = m ? +m[2] : 14, kind = P.shop || "food", name = P.name || "THE SHOP";
    const root = new THREE.Group(); W.scene.add(root); W._room = root;
    CBZ.game = CBZ.game || {}; CBZ.game.mode = "city";
    const storeys = +P.storeys || 1;
    const b = CBZ.cityMakeBuilding(root, 0, 0, w, d, storeys, 0x8a5a48, 1, { retail: true, storefront: true, facade: "shop", district: "commercial", dress: P.style ? { style: P.style } : null });
    W._b = b;
    const door = { nx: 0, nz: -1 };
    let K = { ccx: 0, ccz: -(d / 2 - 2.8), cw: Math.min(w - 2, 4.5), cd: 0.8 };
    if (CBZ.cityFitCounter) K = CBZ.cityFitCounter(b, 0, K.ccx, K.ccz, K.cw, K.cd);
    const lot = { cx: 0, cz: 0, w: w, d: d, kind: kind, town: P.town === "1" ? "Lab" : null };
    lot.building = Object.assign({}, b, { shop: { kind: kind, name: name }, name: name, group: b.group });
    W._lot = lot;
    const civ = CBZ.civicRoomPlan ? CBZ.civicRoomPlan(b, kind) : null;
    if (civ) b._civicRoom = lot.building._civicRoom = civ;
    if (!civ) b.lbox(K.ccx, 0.6, K.ccz, K.cw, 1.2, K.cd, 0x6b4a2a, { solid: true });
    if (CBZ.cityFurnishInterior) CBZ.cityFurnishInterior(b, kind, door);
    if (CBZ.storeGoodsMount && !civ) { b.counterLocal = lot.building.counterLocal = { x: K.ccx, z: K.ccz, w: K.cw, d: K.cd }; const s = CBZ.storeGoodsMount(lot); if (s && s.plan) CBZ.storeGoodsBuildNow(s.plan); }
    CBZ.fitoutDeclare(b, 0, civ ? "civicroom" : "shop", CBZ.interiorFloorRoom ? CBZ.interiorFloorRoom(b, 0) : null,
      { kind: kind, name: name, town: P.town === "1", counter: { x: K.ccx, z: K.ccz, w: K.cw, d: K.cd }, door: b.localDoor, flags: { retail: true } });
    const site = CBZ.fitoutSiteOf(b); if (site) site.lot = lot;
    W._live = CBZ.fitoutBuildNow(b, 0);
    if (CBZ.cityFlushPools) CBZ.cityFlushPools();
    // the lab has no canopy of its own sky inside: what the painted panes hide is not wanted here
    if (CBZ.cityInteriorGlowClear) try { CBZ.cityInteriorGlowClear(-w, w, 0, 5, -d, d, true, true, null); } catch (e) {}
    W._K = K;
  },
  frame: function (W) { return [W._room]; },
  probe: function (W) {
    const L = W._live, b = W._b, K = W._K;
    if (!L || !L.group) return { ok: false, summary: "no fit-out: " + JSON.stringify(CBZ.fitoutAudit().stats) };
    let tris = 0, draws = 0; const by = {};
    L.group.traverse(function (o) {
      if (!o.isMesh || !o.geometry) return;
      const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
      draws++; tris += n; by[(o.material && o.material.name || "?").replace("fitout:", "")] = Math.round(n);
    });
    // the walk from the door to the counter, 1.2 m wide
    const z0 = b.d / 2 - 0.5, z1 = K.ccz + K.cd / 2 + 0.5, blocked = [];
    for (const c of L.cols) if (c.minX < K.ccx + 0.6 && c.maxX > K.ccx - 0.6 && c.minZ < z0 && c.maxZ > z1 && (c.y1 == null || c.y1 > 0.5) && (c.y0 == null || c.y0 < 1.6)) blocked.push([+c.minX.toFixed(2), +c.minZ.toFixed(2)]);
    const st = CBZ.fitoutAudit().stats;
    return { ok: !st.errors && !blocked.length, summary: b.w + "x" + b.d + " FH " + b.FH + " fit " + Math.round(tris) + " tris, " + draws + " draws, " + L.cols.length + " colliders" +
      (blocked.length ? ", WALK BLOCKED at " + JSON.stringify(blocked.slice(0, 4)) : ", walk clear") + (st.errors ? ", PLAN ERROR " + st.lastError : ""), data: by };
  },
});
