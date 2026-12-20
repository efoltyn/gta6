/* tools/terrain-carve-live.js — ONE EXPRESSION for a running Gang City page:
   is there a hole in the ground right now?

   The page-side twin of tools/terrain-carve-check.mjs. Paste it in the console,
   or hand it to a warm world (node <job>/ask.mjs tools/terrain-carve-live.js).
   Read only: it moves nothing and changes nothing. It reads the country plate's
   own index buffers (36 tiles; GPU read-backs that core/batch.js drops again
   after a few seconds), finds every triangle that was cut out of the grid, and
   asks whether all three of its corners are under ONE floor (`worldSurface`
   mesh) that is attached and visible this frame, or on the Commerce Annex's
   island. A cut triangle that is not is a HOLE: from the air it is the sky's
   fog colour with the plate's triangles for an edge.

     holes        must be 0, in every stream state (on foot, in a plane, after a
                  long flight). Before 2026-12-20 the phone world answered 724:
                  nine unbuilt compounds (717) and City Hall's edge (7).
     cut          plate.userData.carvedTriangles: 1354 before, 622 after (phone,
                  downtown boot)
     byPlace      where the holes are: name of the footprint, how many
                  triangles, their bounds in world metres (fly there and look)
     footprints   name / may it cut the plate (absent before the fix) / is a
                  floor over it now                                            */
(function () {
  var C = window.CBZ, T = window.THREE, scene = C.scene, plate = null;
  scene.traverse(function (m) { if (!plate && m.userData && m.userData.authoredSurfaceBounds) plate = m; });
  if (!plate || !C.CONTINENT_PLATE) return { err: "no continent plate in this world" };
  var P = C.CONTINENT_PLATE, SEG = P.seg, N1 = SEG + 1, cw = (P.maxX - P.minX) / SEG, cd = (P.maxZ - P.minZ) / SEG, E = 1e-4;
  var present = new Uint8Array(SEG * SEG * 2), blind = 0;
  plate.children.forEach(function (c) {
    var ix = c.geometry && c.geometry.index && c.geometry.index.array; if (!ix) { blind++; return; }
    for (var i = 0; i < ix.length; i += 3) {
      var a = ix[i], b = ix[i + 1], d = ix[i + 2];
      var sx = a % N1 + b % N1 + d % N1, sy = ((a / N1) | 0) + ((b / N1) | 0) + ((d / N1) | 0);
      present[2 * (((sy / 3) | 0) * SEG + ((sx / 3) | 0)) + (sx % 3) - 1] = 1;
    }
  });
  if (blind) return { err: blind + " plate tiles gave no index array (no WebGL2 read-back): cannot see the cut" };
  // the floors in the scene now
  var rects = [], island = false, box = new T.Box3();
  scene.traverse(function (m) {
    if (!m.isMesh || !m.geometry || !m.userData || !m.userData.worldSurface) return;
    for (var p = m; p; p = p.parent) if (!p.visible) return;
    var g = m.geometry;
    if (m.name === "annex-island-surface") { island = true; return; }
    if (m.userData.sparseTerrain || m.userData.nonRectSurface || g.type === "CircleGeometry" || g.type === "RingGeometry") return;
    if (!g.boundingBox) g.computeBoundingBox();
    box.copy(g.boundingBox).applyMatrix4(m.matrixWorld);
    rects.push([box.min.x, box.max.x, box.min.z, box.max.z]);
  });
  var A = C.city && C.city.arena && C.city.arena.annex, AR = A ? A.radius + 2 + E : 0;
  var asb = plate.userData.authoredSurfaceBounds, by = {}, cut = 0, holes = 0;
  for (var cy = 0; cy < SEG; cy++) for (var cx = 0; cx < SEG; cx++) for (var h = 0; h < 2; h++) {
    if (present[2 * (cy * SEG + cx) + h]) continue;
    cut++;
    // PlaneGeometry's two triangles of a cell: (a, b, d) and (b, c, d)
    var V = h === 0 ? [cx, cy, cx, cy + 1, cx + 1, cy] : [cx, cy + 1, cx + 1, cy + 1, cx + 1, cy];
    var X = [], Z = [], k;
    for (k = 0; k < 3; k++) { X.push(P.minX + V[k * 2] * cw); Z.push(P.minZ + V[k * 2 + 1] * cd); }
    var ok = !!(island && A) && Math.hypot(X[0] - A.cx, Z[0] - A.cz) <= AR && Math.hypot(X[1] - A.cx, Z[1] - A.cz) <= AR && Math.hypot(X[2] - A.cx, Z[2] - A.cz) <= AR;
    for (var i = 0; !ok && i < rects.length; i++) {
      var r = rects[i]; ok = true;
      for (k = 0; k < 3; k++) if (X[k] < r[0] - E || X[k] > r[1] + E || Z[k] < r[2] - E || Z[k] > r[3] + E) { ok = false; break; }
    }
    if (ok) continue;
    holes++;
    var gx = (X[0] + X[1] + X[2]) / 3, gz = (Z[0] + Z[1] + Z[2]) / 3, name = "(no footprint)";
    for (var j = 0; j < asb.length; j++) { var b2 = asb[j]; if (gx >= b2.minX && gx <= b2.maxX && gz >= b2.minZ && gz <= b2.maxZ) { name = b2.name; break; } }
    var G = by[name] || (by[name] = { tris: 0, x: [1e9, -1e9], z: [1e9, -1e9] });
    G.tris++;
    for (k = 0; k < 3; k++) { G.x[0] = Math.min(G.x[0], Math.round(X[k])); G.x[1] = Math.max(G.x[1], Math.round(X[k])); G.z[0] = Math.min(G.z[0], Math.round(Z[k])); G.z[1] = Math.max(G.z[1], Math.round(Z[k])); }
  }
  var st = { built: 0, parked: 0, queued: 0 };
  (C.streamJobs || []).forEach(function (j) { st[j.state] = (st[j.state] || 0) + 1; });
  return {
    holes: holes, cut: cut, reported: plate.userData.carvedTriangles, plateTris: SEG * SEG * 2 - cut, floorsInScene: rects.length, byPlace: by,
    footprints: asb.map(function (b) {
      var over = rects.some(function (r) { return r[0] <= b.minX + 1 && r[1] >= b.maxX - 1 && r[2] <= b.minZ + 1 && r[3] >= b.maxZ - 1; });
      return b.name + (b.carve == null ? "" : b.carve ? " cut" : " kept") + (over ? " +floor" : " -floor");
    }),
    stream: st, player: [Math.round(C.player.pos.x), Math.round(C.player.pos.y), Math.round(C.player.pos.z)], inAircraft: !!C.player._aircraft,
  };
})()
