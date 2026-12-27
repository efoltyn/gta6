/* lab kit "motel": the roadside motel (city/motel.js cityMotelStand), its let rooms, bathrooms and office.
   lab.html?kit=motel&plan=court|row
   Cameras: at:x,y,z:lx,ly,lz on the lot; kit:room<i>[:door|bed|desk|bath|alcove] or kit:guest<i>..., inside a room; kit:office.
   probe: triangles and draws of the whole motel, and of one furnished unit. */
CBZ.lab.kit("motel", {
  about: "a roadside motel: its rooms, bathroom and office at eye height; triangles of a unit",
  uses: [],
  files: ["src/core/seed.js", "src/city/airport_kit.js", "src/city/motel.js"],
  params: { plan: "court" },
  duration: 0.1,
  setup: function (W, P) {
    const THREE = window.THREE, root = new THREE.Group(); W.scene.add(root); W._root = root;
    CBZ.game = CBZ.game || {}; CBZ.game.mode = "city";
    const city = { root: root, lots: [], shopLots: [] }; CBZ.city = Object.assign(CBZ.city || {}, { arena: city });
    W._lot = CBZ.cityMotelStand(city, { name: "THE HALFWAY MOTEL", x: 0, z: 0, nx: 0, nz: 1, hw: 15, hd: 15, reach: 11.5, plan: P.plan });
    W._M = CBZ.cityMotels()[0].M; if (CBZ.cityFlushPools) CBZ.cityFlushPools();
  },
  frame: function (W) { return [W._root]; },
  cam: function (W, spec) {
    const m = /^(room|guest)(\d+)(?::(\w+))?$/.exec(spec), M = W._M; if (spec === "office") { const q = M.office.inside, d = M.desk; return { pos: [q.x, M.gy + 1.75, q.z], look: [d.x, M.gy + 1.1, d.z], fov: 80 }; }
    const r = m && (m[1] === "room" ? M.lets : M.guestRooms)[+m[2]]; if (!r) return null;
    // a unit's own metres (city/motel.js U): its step, just inside the door, is at (1.2, 3.05)
    const yaw = M.yaw + r.yaw, c = Math.cos(yaw), s = Math.sin(yaw), at = function (q) { const u = q[0] - 1.2, v = q[2] - 3.05; return [r.step.x + u * c + v * s, M.gy + 0.11 + q[1], r.step.z - u * s + v * c]; };
    const V = { door: [[1.9, 1.62, 3.5], [-1.2, 0.8, -0.2]], bed: [[1.4, 1.62, -1.2], [-1.6, 0.7, 2.2]], desk: [[-1.6, 1.62, 3.3], [1.2, 0.8, -1.2]], bath: [[0.1, 1.62, -1.85], [-1.3, 0.6, -3.6]], alcove: [[0.7, 1.62, -0.9], [1.0, 1.0, -3.7]] }[m[3] || "door"];
    return V && { pos: at(V[0]), look: at(V[1]), fov: 76 };
  },
  probe: function (W) {
    let tris = 0, draws = 0; const by = {};
    W._root.traverse(function (o) { if (!o.isMesh || !o.geometry) return; const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); draws++; tris += n; const k = (o.parent && o.parent.name || "") + "/" + (o.material && o.material.name || "?"); by[k] = (by[k] || 0) + Math.round(n); });
    return { ok: !!W._M, summary: "motel " + Math.round(tris) + " tris, " + draws + " draws" + "; lets " + (W._M.lets || []).length + ", guests " + (W._M.guestRooms || []).length, data: by };
  },
});
