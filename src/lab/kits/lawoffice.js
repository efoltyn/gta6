/* lab kit "lawoffice": a small town's law office on its lot, its rooms fitted
   out (city/lawoffice.js, city/facades/lawoffice.js), built with the calls a
   town makes (cityFitShell, cityMakeBuilding, lawOffice.install).

   lab.html?kit=lawoffice&lot=20x18&dress=mat:clap,form:gable&name=...&open=1
     lot, door, dress, color   the "building" ingredient's
     name    what is painted over the door ("... POLICE" hangs blue lamps)
     open    1 = the shell is not drawn: the plan from above (--cam top)
   probe(): the rooms built, their draws and triangles, the doors, the lights.
   Inside: --cam at:x,1.6,z:x,1.4,z (the shell is centred on 0, 0). */
CBZ.lab.kit("lawoffice", {
  about: "a small town's law office with its rooms; open=1 shows the plan from above",
  uses: ["street", "building"],
  files: ["src/city/lawoffice.js", "src/city/civic_rooms.js", "src/city/fitout.js", "src/city/fitout_plans.js", "src/city/furniture.js",
    "src/city/interior_programs.js", "src/city/flags.js", "src/city/propuse.js", "src/city/buildings_civic.js"],
  params: { lot: "20x18", name: "TEST SHERIFF" },
  duration: 0.5,
  setup: function (W, P) {
    const m = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(String(P.lot)), lot = m ? [+m[1], +m[2]] : [20, 18], dress = {};
    for (const q of String(P.dress || "").split(",")) { const i = q.indexOf(":"); if (i > 0) dress[q.slice(0, i)] = isFinite(+q.slice(i + 1)) ? +q.slice(i + 1) : q.slice(i + 1); }
    if (/POLICE/i.test(P.name)) dress.police = true;
    const S = W.add("street", { name: "street", lot: lot });
    const h = W.add("building", { name: "building", street: S, style: "lawoffice", dress: dress, storeys: 1, color: dress.body, doorSide: P.door != null ? +P.door : 1, setback: 0.75 });
    const b = h.b, bb = Object.assign({}, b);
    this.bb = bb;
    this.ok = CBZ.lawOffice.install(b, bb, null, P.name);
    if (CBZ.cityShopFront) CBZ.cityShopFront(b, h.side, h.fit.w, h.fit.d, 0x8b8478, P.name, "security");
    if (CBZ.flags && CBZ.flags.flush) CBZ.flags.flush();
    if (P.open === "1") { b.group.updateMatrixWorld(true); b.group.traverse(function (o) { if (o.isMesh && !/flagstaff/.test(o.name)) o.visible = false; }); }
    this.before = new Set(); W.scene.traverse((o) => { if (o.isMesh) this.before.add(o); });
    (CBZ.game || (CBZ.game = {})).mode = "city";                                // (a floor stands only in a city, near somebody)
    if (CBZ.player && CBZ.player.pos) CBZ.player.pos.set ? CBZ.player.pos.set(0, 0.14, 0) : Object.assign(CBZ.player.pos, { x: 0, y: 0.14, z: 0 });
    if (this.ok) CBZ.fitoutBuildNow(b, 0);
  },
  frame: function (W) { return [W.get("building").root]; },
  probe: function (W) {
    let draws = 0, tris = 0; const S = this.before;
    W.scene.traverse(function (o) { if (!o.isMesh || S.has(o) || o.visible === false) return; draws++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); });
    const U = CBZ.cityUnitDoors ? CBZ.cityUnitDoors.all() : [], P = this.ok ? this.bb.shopPlan.law : null;
    return { ok: this.ok && draws > 0, summary: (this.ok ? "rooms: " : "NO PLAN: ") + draws + " draws, " + Math.round(tris) + " tris, " + U.length + " doors" + (CBZ.fitoutAudit && CBZ.fitoutAudit().stats.lastError ? " ERROR " + CBZ.fitoutAudit().stats.lastError : ""),
      data: { draws: draws, tris: tris, doors: U.map(function (d) { return d.label; }), hand: P && P.m, plan: P && { Ti: P.Ti, Bi: P.Bi, vF: P.vF, vR: P.vR, vB: P.vB, aI: P.aI, aO: P.aO, aC: P.aC, aK: P.aK, aE: P.aE, cells: P.cells.length } } };
  },
});
