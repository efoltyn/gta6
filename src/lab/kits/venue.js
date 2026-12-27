/* lab kit "venue": one of city/venues.js's places on the lab floor, its
   ground floor fitted out.

   lab.html?kit=venue&kind=cinema[&w=26&d=19&storeys=1&door=1&floors=0,1&shell=0]
     floors  which storeys are fitted out (default 0)
     shell   0 hides the shell, so the rooms are seen from outside
     cut     metres: nothing above this height is drawn (a look down into it)
     cam kit:a,v[,y]>a,v[,y]   from one place to another in the plan's own metres (a across the front, v in from the door),
             y over the floor of the first storey fitted out
     sheet   1 stands the venue's painted sign sheets in a row at x = 100 */
(function () {
// where the lift will stand, in the plan's own metres (a across the front, v in from the door)
function lift(b, plan) {
  const r = b && plan && CBZ.cityLiftRect ? CBZ.cityLiftRect(b) : null; if (!r) return "";
  const F = plan.F, at = function (x, z) { return [F.s * (x * F.tx + z * F.tz), x * F.inx + z * F.inz + F.halfIn]; }, p = at(r.x0, r.z0), q = at(r.x1, r.z1), f = function (u, w) { return Math.min(u, w).toFixed(1) + ".." + Math.max(u, w).toFixed(1); };
  return ", lift a " + f(p[0], q[0]) + " v " + f(p[1], q[1]) + (plan.S ? ", stair v " + plan.S.v0.toFixed(1) + ", rooms to a " + plan.colR.toFixed(1) : "");
}
CBZ.lab.kit("venue", {
  about: "a venue (cinema, hotel, church, ...) with its rooms; probe counts its draws and triangles",
  uses: ["street"],
  files: ["src/core/texfree.js", "src/systems/stairs.js", "src/city/elevators.js", "src/city/interiorlight.js", "src/city/facade_openings.js", "src/city/buildings.js", "src/city/facade_kit.js", "src/city/facades/*.js", "src/city/furniture.js", "src/city/fitout.js",
    "src/city/economy.js", "src/city/itemicons.js", "src/city/itemassets.js", "src/city/storegoods.js", "src/city/storefixtures.js", "src/city/shopfloor.js", "src/city/gunstore.js", "src/city/office_kit.js", "src/city/television.js", "src/city/public_kit.js", "src/city/civic_rooms.js", "src/city/civic_upper.js", "src/city/downtown_rooms.js", "src/city/venues.js", "src/city/venue_*.js"],
  params: { kind: "cinema" },
  duration: 0.3,
  setup: function (W, P) {
    const THREE = window.THREE, V = CBZ.cityVenues, D = V.kinds[P.kind];
    if (!D) throw new Error("no venue '" + P.kind + "'; known: " + Object.keys(V.kinds).join(", "));
    const root = new THREE.Group(); root.name = "venue"; CBZ.scene.add(root);
    const lots = [], env = { root: root, city: { shopLots: [], lots: lots }, lots: lots, district: "island" };
    const it = V.raise(env, { kind: P.kind, x: 0, z: 0, w: +P.w || 0, d: +P.d || 0, storeys: +P.storeys || 0, side: P.door != null ? +P.door : 1, reach: P.reach != null ? +P.reach : null });
    let r = it.next(); while (!r.done) r = it.next();
    W._venue = r.value; W._root = root; W._floors = P.floors;
    if (CBZ.cityFlushPools) CBZ.cityFlushPools();
    W._rooms = [];
    const b = r.value && r.value.b;
    if (b && CBZ.fitoutBuildNow) for (const k of String(P.floors || "0").split(",")) { const l = CBZ.fitoutBuildNow(b, +k); if (l && l.group) W._rooms.push(l.group); }
    // the stock on its shelves (city/storegoods.js), as the city stands it when you come near
    const shim = r.value && r.value.lot.building.goodsShim;
    if (shim && CBZ.storeGoodsMount) { const m = CBZ.storeGoodsMount(shim); if (m && CBZ.storeGoodsBuildNow) CBZ.storeGoodsBuildNow(m.plan); }
    if (P.sheet) { let x = 100; for (const k in V.sheets) { const q = V.sheets[k], h = 8 * q.H / q.W, m = new THREE.Mesh(new THREE.PlaneGeometry(8, h), new THREE.MeshBasicMaterial({ map: q.tex, side: THREE.DoubleSide })); m.position.set(x, h / 2, 0); x += 8.4; CBZ.scene.add(m); } }
    if (P.shell === "0" && b && b.group) for (const o of b.group.children) if (W._rooms.indexOf(o) < 0) o.visible = false;
    if (+P.cut) { const pl = [new THREE.Plane(new THREE.Vector3(0, -1, 0), +P.cut)]; root.traverse(function (o) { if (o.isMesh) o.material = [].concat(o.material).map(function (m) { const c = m.clone(); c.clippingPlanes = pl; return c; })[0]; }); if (CBZ.renderer) CBZ.renderer.localClippingEnabled = true; }
  },
  frame: function (W) { return [W._root]; },
  cam: function (W, name) {
    const v = W._venue, plan = v && v.lot.building._civicRoom, m = /^([-\d.]+),([-\d.]+)(?:,([-\d.]+))?>([-\d.]+),([-\d.]+)(?:,([-\d.]+))?$/.exec(name || ""); if (!m || !plan) return null;
    const F = plan.F, k = +String(W._floors || "0").split(",")[0], y = v.b.floorTops && v.b.floorTops[k] != null ? v.b.floorTops[k] : (v.b.FH || 3.2) * k, at = function (a, q, h) { return [F.X(+a, +q), y + +h, F.Z(+a, +q)]; };
    return { pos: at(m[1], m[2], m[3] || 1.62), look: at(m[4], m[5], m[6] || 1), fov: 72 };
  },
  probe: function (W) {
    let draws = 0, tris = 0;
    W._root.traverse(function (o) { if (o.isMesh && o.geometry && o.geometry.attributes.position) { draws++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); } });
    let rd = 0, rt = 0; for (const g of W._rooms) g.traverse(function (o) { if (o.isMesh && o.geometry && o.geometry.attributes.position) { rd++; const q = o.geometry; rt += (q.index ? q.index.count : q.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); } });
    const v = W._venue, b = v && v.b;
    const plan = v && v.lot.building._civicRoom;
    return { ok: !!v, summary: (v ? v.lot.building.name : "nothing raised") + ": " + draws + " draws, " + Math.round(tris) + " tris, rooms " + W._rooms.length + " (" + rd + " draws, " + Math.round(rt) + " tris)" + (plan ? "" : ", NO PLAN") + lift(b, plan) + (b && b.colliders ? ", " + b.colliders.length + " colliders" : ""),
      data: { draws: draws, tris: Math.round(tris), h: b && b.h, vendor: v && v.lot.building.vendorSpot } };
  },
});
})();
