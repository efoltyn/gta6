/* ============================================================
   city/precinct_site.js — THE PRECINCT'S LOT: where the police station
   stands, with its yard for the cruisers.

   The precinct (games/police.js, PRECINCT 13) is a site venue: it had no
   lot kind, so it searched outward from the city for open flat ground and,
   once the coast came to the downtown, found it on the north beach, with
   sand and loungers inside the building. A city puts its police station
   in the downtown on a street, with a yard behind a fence for the cars.

   The WHERE is the world plan's (src/world/worldplan.js sites.precinct,
   published as CBZ.cityPrecinctSite(): the building's origin, its street
   door, the kerb, the yard and its bays). This file claims that ground
   once the boroughs have planned theirs (order 44: the block was left
   empty between their two arterials, and a region there before order 43
   would make Gang City North cut its own street at the precinct's door), lays it flat, and paves it: the forecourt from the door to the kerb,
   the yard beside the building with its bays painted and a fence round it,
   open to the street. The building and everything in it stay
   games/police.js's; the cruisers in the bays are the police's to park
   (CBZ.cityPrecinctSite().yard.bays).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.addLandmass) return;
  const THREE = window.THREE;
  const BGU = THREE.BufferGeometryUtils;
  const cmat = CBZ.cmat || CBZ.mat || function (c) { return new THREE.MeshLambertMaterial({ color: c }); };

  function slab(list, x0, z0, x1, z1, y) {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
    list.push(g);
  }
  function mesh(root, list, col, step) {
    if (!list.length) return;
    const g = BGU && BGU.mergeBufferGeometries ? BGU.mergeBufferGeometries(list) : list[0];
    let m = cmat(col);
    if (step) { m = m.clone(); m.polygonOffset = true; m.polygonOffsetFactor = -step; m.polygonOffsetUnits = -2 * step; }
    const o = new THREE.Mesh(g, m);
    o.receiveShadow = true; o.matrixAutoUpdate = false; o.updateMatrix(); o.name = "precinct-lot";
    root.add(o);
  }

  CBZ.addLandmass(function (city) {
    const S = CBZ.cityPrecinctSite && CBZ.cityPrecinctSite();
    if (!S || !city || !city.root) return;
    const L = S.lot, Y = S.yard, root = city.root;
    CBZ.registerCityRegion(city, { name: "Precinct 13", subtitle: "Gang City Police", kind: "rect", biome: "precinct",
      minX: L.minX, maxX: L.maxX, minZ: L.minZ, maxZ: L.maxZ, pad: 2 });
    if (CBZ.terrainFlattenUnder) CBZ.terrainFlattenUnder({ minX: L.minX, maxX: L.maxX, minZ: L.minZ, maxZ: L.maxZ, pad: 6, name: "precinct" });
    if (CBZ.registerNoSpawnZone) { try { CBZ.registerNoSpawnZone(city, { minX: Y.minX, maxX: Y.maxX, minZ: Y.minZ, maxZ: Y.maxZ, label: "precinct-yard" }); } catch (e) {} }
    const conc = [], asph = [], paint = [];
    // the lot's ground, the forecourt (door to kerb), the yard: walked on at
    // the height they are drawn (the yard's top wins inside the lot's)
    slab(conc, L.minX, L.minZ, L.maxX, L.maxZ, 0.04);
    slab(asph, Y.minX, Y.minZ, Y.maxX, Y.maxZ, 0.06);
    if (CBZ.platforms) {
      CBZ.platforms.push({ minX: L.minX, maxX: L.maxX, minZ: L.minZ, maxZ: L.maxZ, top: 0.04 },
        { minX: Y.minX, maxX: Y.maxX, minZ: Y.minZ, maxZ: Y.maxZ, top: 0.06 });
      if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    }
    // the bays: a white line either side of each, nose to the back fence
    // (paint on the asphalt: its polygon offset lifts it, not 2 cm of air)
    const few = CBZ.deviceClass === "phone", bits = [], col = new THREE.Color(), H = 2.4, F = Y.maxZ - 8;
    const solid = (x, z, w, d, h) => { if (CBZ.colliders) CBZ.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, y0: 0, y1: h }); };
    const tint = (g, c) => { col.setHex(c); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; } g.setAttribute("color", new THREE.BufferAttribute(a, 3)); bits.push(g); };
    const box = (x, y, z, w, h, d, c) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); tint(g, c); };
    const rod = (x, y, z, r, h, c, r1) => { const g = new THREE.CylinderGeometry(r1 || r, r, h, few ? 6 : 12); g.translate(x, y, z); tint(g, c); };
    Y.bays.forEach(function (b) {
      for (const s of [-1, 1]) slab(paint, b.x + s * 1.5 - 0.06, b.z - 2.6, b.x + s * 1.5 + 0.06, b.z + 2.6, 0.062);
      box(b.x, 0.12, b.z - 3.3, 1.8, 0.12, 0.16, 0xb4b0a4); solid(b.x, b.z - 3.3, 1.8, 0.16, 0.18);      // the stop its wheels come up to
    });
    for (let k = 0; k < 5; k++) for (let i = 0; i < 2; i++) slab(paint, Y.bays[k].x - 0.06, Y.minZ + 16 + i * 14, Y.bays[k].x + 0.06, Y.minZ + 18.4 + i * 14, 0.062);
    // the fence: chain link with its three wires at the back and both sides; the street side stays open, a car leaves its bay straight out
    if (CBZ.airfieldParts && CBZ.airfieldParts.fence) {
      CBZ.airfieldParts.fence(root, [[Y.maxX, Y.minZ, Y.minX, Y.minZ], [Y.minX, Y.minZ, Y.minX, F], [Y.maxX, F, Y.maxX, Y.minZ]],
        { height: H, step: 3.2, center: { x: (Y.minX + Y.maxX) / 2, z: (Y.minZ + Y.maxZ) / 2 }, id: "precinct:yard", name: "precinct-fence", solid: true, knockable: true, barbed: true });
    }
    /* BETWEEN THE WAYS OUT (3 m of ground nobody drives over): bollards on the street line, two lamps, the pump the
       cruisers are filled at with its hose, the extinguisher and the wash-down tap by the fence */
    const gap = (k) => Y.minX + 6.5 + k * 6;
    for (let k = 0; k < 4; k++) for (const e of [-0.6, 0.6]) {
      const x = gap(k) + e; rod(x, 0.5, F, 0.07, 0.9, 0xe0b01e); rod(x, 0.96, F, 0.07, 0.05, 0xe0b01e, 0.02); rod(x, 0.72, F, 0.073, 0.12, 0x1c1e22); solid(x, F, 0.16, 0.16, 1);
    }
    for (const k of [0, 3]) {
      const x = gap(k), z = Y.minZ + 20;
      rod(x, 0.35, z, 0.26, 0.6, 0x9a9890); rod(x, 3.8, z, 0.09, 6.4, 0x59606a, 0.055); box(x, 7.0, z, 2.2, 0.07, 0.07, 0x59606a);
      for (const e of [-1, 1]) { box(x + e * 1.05, 6.98, z, 0.62, 0.09, 0.3, 0x3a4048); box(x + e * 1.05, 6.93, z, 0.52, 0.02, 0.24, 0xfff4d8); }
      solid(x, z, 0.5, 0.5, 7);
    }
    {
      const x = gap(1), z = Y.minZ + 21;
      box(x, 0.14, z, 1.1, 0.16, 3.6, 0xb4b0a4); solid(x, z, 1.1, 3.6, 0.22);
      box(x, 0.98, z, 0.5, 1.52, 0.72, 0xe6e6e0); box(x, 1.8, z, 0.54, 0.14, 0.76, 0x1b2a44); box(x, 0.32, z, 0.52, 0.2, 0.74, 0x1b2a44);
      for (const e of [-1, 1]) { box(x + e * 0.255, 1.42, z, 0.012, 0.3, 0.5, 0x14181c); box(x + e * 0.263, 1.46, z, 0.004, 0.1, 0.36, 0x9fc7a8); box(x + e * 0.29, 1.0, z + 0.22, 0.06, 0.3, 0.12, 0x2a2d32); }
      solid(x, z, 0.54, 0.76, 1.9);
      const hose = new THREE.TorusGeometry(0.34, 0.018, few ? 3 : 6, few ? 8 : 18, Math.PI); hose.rotateZ(Math.PI); hose.rotateY(Math.PI / 2); hose.translate(x + 0.32, 0.92, z - 0.12); tint(hose, 0x15171a);
      for (const e of [-1.5, 1.5]) { rod(x, 0.62, z + e, 0.075, 0.9, 0xe0b01e); solid(x, z + e, 0.16, 0.16, 1.1); }
    }
    for (const k of [0, 3]) { const x = gap(k); for (const e of [-0.92, 0.92]) rod(x + e, 1.2, F, 0.035, 2.4, 0x8f979f); box(x, 2.0, F + 0.055, 2.06, 0.75, 0.03, 0x59606a); solid(x, F, 1.95, 0.1, 2.4); }
    { const x = Y.minX + 0.45, z = Y.minZ + 14; box(x, 0.65, z, 0.3, 1.25, 0.3, 0x59606a); box(x + 0.16, 0.85, z, 0.03, 0.62, 0.24, 0xb3261e); rod(x, 0.75, z + 1.2, 0.03, 1.4, 0x8f979f); box(x + 0.08, 1.3, z + 1.2, 0.18, 0.05, 0.05, 0x8f979f); solid(x, z, 0.34, 0.34, 1.3); }
    const all = BGU.mergeBufferGeometries(bits.map((g) => { const f = g.toNonIndexed(); f.deleteAttribute("uv"); return f; })), M = new THREE.Mesh(all, new THREE.MeshLambertMaterial({ vertexColors: true }));
    M.castShadow = !few; M.receiveShadow = true; M.matrixAutoUpdate = false; M.name = "precinct-yard"; root.add(M);
    // the board at the way in, and the numbers on the ground: one sheet
    const W = few ? 256 : 512, draw = (g) => {
      const u = W / 512; g.scale(u, u); g.fillStyle = "#1b2a44"; g.fillRect(0, 0, 512, 176); g.strokeStyle = "#f2eedc"; g.lineWidth = 6; g.strokeRect(10, 10, 492, 156);
      g.fillStyle = "#f2eedc"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "700 58px Arial, Helvetica, sans-serif"; g.fillText("POLICE VEHICLES", 256, 62, 460); g.font = "700 40px Arial, Helvetica, sans-serif"; g.fillText("KEEP THIS WAY CLEAR", 256, 124, 460);
      g.fillStyle = "#2e3034"; g.fillRect(0, 176, 512, 80); g.fillStyle = "#e8e8e2"; g.font = "700 76px Arial, Helvetica, sans-serif"; for (let k = 0; k < 5; k++) g.fillText(k < 4 ? String(k + 1) : "SRT", 51 + k * 102, 220, 92);
    };
    const c = document.createElement("canvas"); c.width = W; c.height = W / 2; const g2 = c.getContext("2d"); if (!g2) { mesh(root, conc, 0x9a9890, 0); mesh(root, asph, 0x2e3034, 1); CBZ.jailBuildDesk?.(city,S); return; }
    draw(g2); const map = new THREE.CanvasTexture(c), sheet = [];
    const quad = (w, h, u0, v0, u1, v1) => { const g = new THREE.PlaneGeometry(w, h), a = g.attributes.uv; for (let i = 0; i < 4; i++) a.setXY(i, a.getX(i) ? u1 : u0, a.getY(i) ? v1 : v0); sheet.push(g); return g; };
    Y.bays.forEach((b, k) => { const g = quad(1.02, 0.8, k * 0.2, 0, (k + 1) * 0.2, 0.3); g.rotateX(-Math.PI / 2); g.translate(b.x, 0.064, b.z + 3.4); });
    for (const k of [0, 3]) quad(2.0, 0.69, 0, 0.3125, 1, 1).translate(gap(k), 2.0, F + 0.09);
    for (const g of sheet) g.deleteAttribute("normal"); const N = BGU.mergeBufferGeometries(sheet); N.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ map }); mat.polygonOffset = true; mat.polygonOffsetFactor = -3; mat.polygonOffsetUnits = -6;
    const n = new THREE.Mesh(N, mat); n.name = "precinct-signs"; n.matrixAutoUpdate = false; root.add(n);
    mesh(root, conc, 0x9a9890, 0); mesh(root, asph, 0x2e3034, 1); mesh(root, paint, 0xe8e8e2, 2);
    CBZ.jailBuildDesk?.(city,S);
  }, 44);
})();
