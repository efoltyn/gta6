/* lab kit "town-row": town shop fronts side by side, as a street has them,
   each with the spec src/frontier/towns.js writes for a lot.

     node tools/lab/run.mjs --kit town-row --frames 0 --cam at:0,1.7,24:0,4,0 \
       --params 'row=alpine/variant:chalet/st:2/color:cfc4b0/snow:1,mainstreet/material:brick/st:3'

   row     fronts, comma between; a front is style/key:value/... Its keys go into
           the spec (hex where a colour is meant) but for st (storeys), w, d (the
           shell), fh, name, kind (the trade), set (how far back it stands), gap (to
           the next), walk (depth of a covered walk; walkkind), bg fg face (the sign)
   sign=1  a shop front's own fascia, name and awnings (default 1)            */
CBZ.lab.kit("town-row", {
  about: "a street of town shop fronts, one spec each",
  uses: ["street"],
  files: ["src/city/facade_openings.js", "src/city/buildings.js", "src/city/facade_kit.js", "src/city/facades/*.js"],
  duration: 0.3,
  setup: function (W, P) {
    const THREE = window.THREE, COL = { color: 1, upper: 1, trim: 1, roof: 1, frame: 1, accent: 1, iron: 1, corn: 1, bg: 1, fg: 1 }, list = String(P.row || "mainstreet/st:2").split(",").map(function (s) {
      const q = s.split("/"), o = { style: q[0], front: true, side: 0.7 }, r = { st: 1, w: 14, d: 12, color: 0x9a8a70, name: "Hardware & Feed", kind: "hardware", set: 0, gap: 1.4 };
      for (const kv of q.slice(1)) { const i = kv.indexOf(":"), k = kv.slice(0, i), v = kv.slice(i + 1), n = COL[k] ? parseInt(v, 16) : isNaN(+v) ? v : +v; if (k in r || k === "fh") r[k] = n; else if (k === "walk") o.walk = Object.assign(o.walk || {}, { d: n }); else if (k === "walkkind") o.walk = Object.assign(o.walk || {}, { kind: n }); else if (k === "bg" || k === "fg" || k === "face") o.sign = Object.assign(o.sign || {}, { [k]: n }); else o[k] = n === "false" ? false : n; }
      return Object.assign(r, { dress: o });
    });
    const S = W._rowStats = []; let x = -list.reduce(function (a, r) { return a + r.w + r.gap; }, 0) / 2;
    const root = new THREE.Group(); W.scene.add(root);
    for (const r of list) {
      x += (r.w + r.gap) / 2;
      const z = -r.set - r.d / 2, o = { retail: true, dress: r.dress, reach: 2.6, openRoof: false }; if (r.fh) o.fh = r.fh;
      const b = CBZ.cityMakeBuilding(root, x, z, r.w, r.d, r.st, r.color, 1, o);
      if (P.sign !== "0") CBZ.cityShopFront(b, 1, r.w, r.d, 0x9a5a3a, r.name, r.kind);
      let n = 0, t = 0; b.group.traverse(function (m) { if (m.isMesh && m.geometry) { n++; t += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; } });
      S.push(r.dress.style + (r.dress.variant ? "/" + r.dress.variant : "") + " " + r.st + "st " + n + " meshes " + Math.round(t) + " tris");
      x += (r.w + r.gap) / 2;
    }
    if (CBZ.cityFlushPools) CBZ.cityFlushPools();
    W._row = root;
  },
  frame: function (W) { return [W._row]; },
  probe: function (W) { return { ok: W._rowStats.length > 0, summary: W._rowStats.join(" | "), data: W._rowStats }; },
});
