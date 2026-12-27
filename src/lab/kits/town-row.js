/* lab kit "town-row": town shop fronts side by side, as a street has them,
   each with the spec src/frontier/towns.js writes for a lot.

     node tools/lab/run.mjs --kit town-row --frames 0 --cam at:0,1.7,24:0,4,0 \
       --params 'row=alpine/variant:chalet/st:2/color:cfc4b0/snow:1,mainstreet/material:brick/st:3'

   row     fronts, comma between; a front is style/key:value/... Its keys go into
           the spec (hex where a colour is meant) but for st (storeys), w, d (the
           shell), fh, name, kind (the trade), set (how far back it stands), gap (to
           the next), walk (depth of a covered walk; walkkind), bg fg face (the sign)
           door (kind), dpaint, dtrim: the joinery; let=1: a shop to let
   sign=1  a shop front's own fascia, name and awnings (default 1)            */
CBZ.lab.kit("town-row", {
  about: "a street of town shop fronts, one spec each",
  uses: ["street"],
  files: ["src/city/interiorlight.js", "src/city/facades/house_skin.js", "src/city/facade_openings.js", "src/city/buildings.js", "src/city/facade_kit.js", "src/city/facades/*.js"],
  duration: 0.3,
  setup: function (W, P) {
    const THREE = window.THREE, COL = { color: 1, upper: 1, trim: 1, roof: 1, frame: 1, accent: 1, iron: 1, corn: 1, bg: 1, fg: 1, dpaint: 1, dtrim: 1 }, list = String(P.row || "mainstreet/st:2").split(",").map(function (s) {
      const q = s.split("/"), o = { style: q[0], front: true, side: 0.7 }, r = { st: 1, w: 14, d: 12, color: 0x9a8a70, name: "Hardware & Feed", kind: "hardware", set: 0, gap: 1.4, dt: 0 };
      for (const kv of q.slice(1)) { const i = kv.indexOf(":"), k = kv.slice(0, i), v = decodeURIComponent(kv.slice(i + 1)), n = COL[k] ? parseInt(v, 16) : isNaN(+v) ? v : +v; if (k in r || k === "fh" || k === "let") r[k] = n; else if (k === "door") o.door = Object.assign({ paint: 0x2f4a3c, trim: 0xcdbb8a, metal: { plank: 0x2b2b2d, carved: 0x2b2b2d, steel: 0xc4c8cc }[v] || 0xa8843f }, o.door, { kind: v }); else if (k === "dpaint" || k === "dtrim") o.door = Object.assign(o.door || {}, { [k.slice(1)]: n }); else if (k === "walk") o.walk = Object.assign(o.walk || {}, { d: n }); else if (k === "walkkind") o.walk = Object.assign(o.walk || {}, { kind: n }); else if (k === "next") o.next = v.split("~").map(Number); else if (k === "bg" || k === "fg" || k === "face") o.sign = Object.assign(o.sign || {}, { [k]: n }); else o[k] = n === "false" ? false : n; }
      return Object.assign(r, { dress: o });
    });
    const S = W._rowStats = []; let x = -list.reduce(function (a, r) { return a + r.w + r.gap; }, 0) / 2;
    const root = new THREE.Group(); W.scene.add(root);
    const mode = CBZ.game.mode; CBZ.game.mode = "city";      // (a shop's glass, its painted room and its lining are the city's)
    for (const r of list) {
      x += (r.w + r.gap) / 2;
      const z = -r.set - r.d / 2, o = { retail: true, dress: r.dress, reach: 2.6, openRoof: false }; if (r.fh) o.fh = r.fh; if (r.let) o.vacant = true; if (r.dt) o.doorT = r.dt;
      const b = CBZ.cityMakeBuilding(root, x, z, r.w, r.d, r.st, r.color, 1, o);
      if (P.sign !== "0") CBZ.cityShopFront(b, 1, r.w, r.d, 0x9a5a3a, r.name, r.kind);
      let n = 0, t = 0; b.group.traverse(function (m) { if (m.isMesh && m.geometry) { n++; t += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; } });
      S.push(r.dress.style + (r.dress.variant ? "/" + r.dress.variant : "") + " " + r.st + "st " + n + " meshes " + Math.round(t) + " tris");
      x += (r.w + r.gap) / 2;
    }
    if (CBZ.cityFlushPools) CBZ.cityFlushPools();
    CBZ.game.mode = mode;
    if (CBZ.cityInteriorGlowClear) CBZ.cityInteriorGlowClear(-1e4, 1e4, -9, 99, -1e4, 1e4, false, true);      // (no floor is furnished here: the painted rooms stay)
    W._row = root;
  },
  frame: function (W) { return [W._row]; },
  probe: function (W) { return { ok: W._rowStats.length > 0, summary: W._rowStats.join(" | "), data: W._rowStats }; },
});
