/* lab kit "lawplace": the places of the law, and of those who break it, inside.

   lab.html?kit=lawplace&place=precinct            games/police.js on a flat pad, its street door on +z
   lab.html?kit=lawplace&place=hideout&size=20x16&storeys=3&floors=0,1,2
   lab.html?kit=lawplace&place=yard                the precinct's cruiser yard, its middle at the origin (city/precinct_site.js)
   lab.html?kit=lawplace&place=prison              the whole jail, in its own numbers (core/prisonlazy.js)
     cut   metres: nothing above this height is drawn; open=1: every hung door stands open
   probe(): draws and triangles of what stands (list=1: the heaviest meshes;
   solids=1 with --json: every collider). (The courthouse and the federal building: kit shoproom.) */
CBZ.lab.kit("lawplace", {
  about: "precinct, gang hideout or the jail, inside; probe = draws and triangles",
  uses: [],
  files: (function () {
    const P = CBZ.lab.params || {}, place = P.place || "precinct", rooms = ["src/city/facade_openings.js", "src/city/buildings.js", "src/city/facade_kit.js", "src/city/facades/mainstreet.js",
      "src/city/furniture.js", "src/city/interior_programs.js", "src/city/fitout.js", "src/city/propuse.js", "src/city/screens.js", "src/city/shopfloor.js", "src/city/gunstore.js", "src/city/office_kit.js", "src/city/television.js", "src/city/civic_rooms.js"];
    if (place === "precinct") return rooms.concat(["src/core/clockface.js", "src/city/lawoffice.js", "src/city/flags.js", "src/city/cctv.js", "src/core/packages.js", "src/games/police.js"]);
    if (place === "yard") return ["src/world/worldplan.js", "src/city/airport_kit.js", "src/city/jail_desk.js", "src/city/precinct_site.js"];
    if (place === "hideout") return rooms.concat(["src/city/fitout_gang.js"]);
    return ["src/core/prisonlazy.js"].concat(["ground", "yard", "yardfurniture", "cellblock", "corridors", "cafeteria", "prisonwings", "southblock", "adminwing", "gunroom", "lounge", "ventilation", "props",
      "clutter", "prisonoutside", "prisongrounds", "building_dress", "roofs", "towers", "razorwire", "door", "exit", "escape_routes"].map(function (f) { return "src/world/" + f + ".js"; }));
  })(),
  depth: 1,
  duration: 0.1,
  setup: function (W, P) {
    const T = window.THREE, place = P.place || "precinct"; CBZ.game = CBZ.game || {}; CBZ.game.mode = "city";
    const n0 = CBZ.scene.children.slice(); W._name = place;
    if (place === "precinct") { CBZ.CONFIG.GAME_PACKAGES = true; CBZ.games.devMount("precinct13") || CBZ.games.devMount(CBZ.games.list()[0]); }
    else if (place === "yard") {
      const S = CBZ.cityPrecinctSite(), root = new T.Group(), A = { root, regions: [], land: [] }; CBZ.city = CBZ.city || {}; CBZ.city.arena = A; CBZ.registerCityRegion = function () {}; CBZ.registerNoSpawnZone = null; CBZ.scene.add(root);
      for (const f of CBZ._landmassBuilders || []) if (/cityPrecinctSite/.test(String(f.fn))) try { f.fn(A); } catch (e) { console.error("yard: " + e.message + " " + String(e.stack).slice(0, 300)); }
      root.position.set(-(S.yard.minX + S.yard.maxX) / 2, 0, -(S.yard.minZ + S.yard.maxZ) / 2); root.updateMatrixWorld(true);
    } else if (place === "hideout") {
      const m = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(String(P.size || "20x16")), w = +m[1], d = +m[2], st = +P.storeys || 3, root = new T.Group(); CBZ.scene.add(root);
      const o = { facade: "office", district: "industrial", keepPlanes: true }; if (CBZ.hideoutBackDoorSpan) o.backDoor = CBZ.hideoutBackDoorSpan(w, d, 1, 0, 0, st);
      const b = CBZ.cityMakeBuilding(root, 0, 0, w, d, st, 0x8a5a48, 1, o); CBZ.fitoutDeclareBuilding(b, "hideout", { door: b.localDoor });
      for (const k of String(P.floors || "0").split(",")) CBZ.fitoutBuildNow(b, +k);
      if (CBZ.cityFlushPools) CBZ.cityFlushPools();
    } else { CBZ.game.mode = "escape"; CBZ.bootComplete = true; if (!CBZ.prisonRoot) { CBZ.prisonRoot = new T.Group(); CBZ.scene.add(CBZ.prisonRoot); } CBZ.ensurePrison(); CBZ.scene.fog = null; const H = new T.HemisphereLight(0xffffff, 0x9a9a92, 1.9), D = new T.DirectionalLight(0xfff4e0, 0.9); D.position.set(60, 120, 40); CBZ.scene.add(H, D); H.intensity = 1.1; D.intensity = 0.5; }
    if (P.open && CBZ.cityUnitDoors) { for (const d of CBZ.cityUnitDoors.all()) CBZ.cityUnitDoors.setOpen(d, true, "body"); if (CBZ.stepUnitDoors) CBZ.stepUnitDoors(3); }
    const added = CBZ.scene.children.filter(function (c) { return n0.indexOf(c) < 0; }); if (place === "prison" && CBZ.prisonRoot && added.indexOf(CBZ.prisonRoot) < 0) added.push(CBZ.prisonRoot); W._added = added;
    if (+P.cut) { const pl = [new T.Plane(new T.Vector3(0, -1, 0), +P.cut)]; if (CBZ.renderer) CBZ.renderer.localClippingEnabled = true; for (const a of added) a.traverse(function (o) { if (o.isMesh) for (const q of [].concat(o.material)) q.clippingPlanes = pl; }); }
  },
  frame: function (W) { return W._added; },
  probe: function (W) {
    const T0 = window.THREE;
    let d = 0, t = 0; for (const a of W._added) a.traverse(function (o) { if (!o.isMesh || !o.visible || !o.geometry) return; d++; const g = o.geometry; t += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); });
    if (CBZ.lab.params.list) { const L = []; for (const a of W._added) a.traverse(function (o) { if (o.isMesh && o.visible && o.geometry) L.push(Math.round((o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3) + " " + (o.name || o.parent.name || o.parent.type) + "/" + o.geometry.type.replace("Geometry", "") + (function () { const b = new T0.Box3().setFromObject(o); return " [" + [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map(function (v) { return v.toFixed(1); }).join(" ") + "]"; })()); }); console.error("MESHES " + L.sort(function (x, y) { return parseInt(y, 10) - parseInt(x, 10); }).slice(0, 60).join(", ")); }
    return { ok: d > 0, summary: W._name + ": " + d + " draws, " + Math.round(t) + " tris", data: { draws: d, tris: Math.round(t), solids: CBZ.lab.params.solids ? (CBZ.colliders || []).map(function (c) { return { x0: c.minX, x1: c.maxX, z0: c.minZ, z1: c.maxZ, y0: c.y0 == null ? 0 : c.y0, y1: c.y1 == null ? 9 : c.y1, door: !!c.door }; }) : 0 } };
  },
});
