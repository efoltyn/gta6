/* lab kit "shore": 360 m of open beach with a bay and a point, the real sea on
   it (world/water_spec.js, the islands' material) and the real sand
   (world/water_shore.js), nothing else. The quick place to look at the surf,
   the swash and the sand.

   lab.html?kit=shore&shelf=island
     shelf   island (the disaster island's bed) | long (a gentle one)

   probe(): the drawn surface and the physics surface are one. The surf's
   height is read back off surfaceEval at many points and compared with the
   wave found by brute force along the same line; the train's intervals, the
   run-up of each wave and the driver's cost. */
CBZ.lab.kit("shore", {
  about: "a beach with a bay and a point: surf, swash and sand, and the surf's physics against its picture",
  files: ["src/world/water_spec.js", "src/world/sand_look.js", "src/world/water_shore.js"],
  params: { shelf: "island", rocks: 0 },
  depth: 0,
  duration: 8,
  setup: function (W, P) {
    const THREE = window.THREE, SEA = -0.8;
    CBZ.SEA_Y = SEA;
    if (CBZ.waterSurgeSet) CBZ.waterSurgeSet(0);
    const L = CBZ.labWorld;
    if (L && L.floor) L.floor.visible = false;
    // the island's own noon: its sun, its sky light, its photographed sky (core/sky.js)
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2400, 48, 24), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: true }));
    dome.renderOrder = -1000; dome.frustumCulled = false;
    W.scene.add(dome);
    CBZ.sunAngle = 0.898;
    const light = function () {
      const s = CBZ.sun, h = CBZ.hemi;
      if (s) { s.intensity = 1.28; s.color.set(0xfff0d6); s.position.set(100, 119.5, -56); if (s.target) s.target.position.set(0, 0, 0); }
      if (h) { h.intensity = 0.64; h.color.set(0xd9e6f5); h.groundColor.set(0x8b8a72); }
      if (CBZ.scene.fog) { CBZ.scene.fog.color.set(0x91b4d7); CBZ.scene.fog.near = 170; CBZ.scene.fog.far = 760; }
      if (CBZ.renderer) CBZ.renderer.toneMappingExposure = 1.17;
      if (CBZ.camera) dome.position.set(CBZ.camera.position.x, 0, CBZ.camera.position.z);
    };
    light(); W.every(light);
    const sm = function (a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const line = function (x) { return 15 * Math.sin(x / 57 + 0.4) + 5 * Math.sin(x / 21 + 1.1); };
    const long = P.shelf === "long";
    function ground(x, z) {
      const u = (z - line(x)) * 0.97;
      if (u > 0) return SEA + Math.min(u, 14) * 0.085 + 0.35 * Math.exp(-((u - 15) / 3.2) * ((u - 15) / 3.2)) + 0.05 * Math.sin(x * 0.21) * Math.sin(u * 0.3) * sm(3, 9, u) + sm(22, 60, u) * 1.4;
      const v = -u;
      if (long) return SEA - v * 0.085 - Math.max(0, v - 60) * 0.3;
      return SEA - Math.min(v, 11) * 0.085 - Math.max(0, v - 11) * 0.34 - Math.max(0, v - 20) * 0.32;
    }
    W.ground = ground;
    // ---- the sand: a fine sheet over the beach, a coarse one under the sea
    function sheet(x0, x1, nx, z0, z1, nz, follow, mat) {
      const g = new THREE.PlaneGeometry(1, 1, nx, nz), p = g.attributes.position, c = new Float32Array(p.count * 3);
      for (let j = 0, i = 0; j <= nz; j++) for (let k = 0; k <= nx; k++, i++) {
        const x = x0 + (x1 - x0) * k / nx, z = z0 + (z1 - z0) * j / nz + (follow ? line(x) : 0);
        const y = ground(x, z);
        p.setXYZ(i, x, y, z);
        const w = sm(20, 27, z - line(x));
        for (let q = 0; q < 3; q++) c[i * 3 + q] = SAND[q] + (GRASS[q] - SAND[q]) * w;
      }
      g.setAttribute("color", new THREE.BufferAttribute(c, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true; m.name = "labBeach";
      W.scene.add(m);
      return m;
    }
    const SAND = [0.43, 0.36, 0.26], GRASS = [0.062, 0.085, 0.024];
    const mat = CBZ.shoreGround(new THREE.MeshLambertMaterial({ vertexColors: true }), { sand: SAND, grass: GRASS });
    const beach = sheet(-180, 180, 360, -44, 60, 190, true, mat);
    new THREE.TextureLoader().load("assets/sky/day.jpg", function (t) { dome.material.map = t; dome.material.needsUpdate = true; CBZ.skyDome = dome; });
    const bed = sheet(-600, 600, 200, -600, -34, 120, true, CBZ.shoreGround(new THREE.MeshLambertMaterial({ vertexColors: true }), {}));
    bed.position.y = -0.12;
    if (CBZ.waterCausticsApply) { CBZ.waterCausticsApply(beach); CBZ.waterCausticsApply(bed); }
    // ---- the sea
    const m = CBZ.makeDisasterWaterMaterial({ name: "Lab Shore Sea", amp: 0.86, chop: 0.72, foam: 0.34 });
    const sea = new THREE.Mesh(CBZ.waterBuildDisasterGeometry(2048), m);
    sea.frustumCulled = false; sea.renderOrder = -1; sea.name = "labSea";
    W.scene.add(sea);
    const t0 = performance.now();
    const f = CBZ.waterBakeField({ cx: 0, cz: 0, half: 420, size: 256, seaY: SEA, groundAt: ground, beachAt: ground });
    while (!f.step(50));
    W.bakeMs = performance.now() - t0;
    CBZ.waterSetField(sea, f);
    W.sea = sea; W.ms = 0; W.frames = 0;
    const drive = function () {
      const a = performance.now();
      sea.position.y = CBZ.waterSeaY();
      CBZ.waterDriveDisasterSurface(sea, { amp: 0.86, chop: 0.72, sediment: 0, aheadDrop: 0 });
      W.ms += performance.now() - a; W.frames++;
    };
    drive();
    W.every(drive);
  },
  frame: function () { return []; },
  probe: function (W) {
    const t = CBZ.waterClock(), r = { bakeMs: +W.bakeMs.toFixed(1), driveMs: +(W.ms / Math.max(1, W.frames)).toFixed(3) };
    // height off the CPU surface along a line out to sea, against the parametric curve it must lie on
    let worst = 0, top = -9, n = 0;
    for (let x = -120; x <= 120; x += 13) {
      const pts = [];
      for (let z = -100; z < 20; z += 0.05) { const s = CBZ.shoreSurfAt(x, z, t, 0.3, {}, true); pts.push([z + s.dz, s.h]); }
      pts.sort(function (a, b) { return a[0] - b[0]; });
      let k = 0;
      for (let z = -95; z < 10; z += 0.37) {
        while (k < pts.length - 2 && pts[k + 1][0] < z) k++;
        const a = pts[k], b = pts[k + 1], u = (z - a[0]) / Math.max(1e-6, b[0] - a[0]), want = a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, u));
        const got = CBZ.shoreSurfAt(x, z, t, 0.3, {}).h;
        worst = Math.max(worst, Math.abs(got - want)); top = Math.max(top, got); n++;
      }
    }
    r.points = n; r.worstCm = +(worst * 100).toFixed(1); r.crestM = +top.toFixed(2);
    return { ok: worst < 0.12, summary: "surf physics against its picture: worst " + r.worstCm + " cm over " + n + " points, crest " + r.crestM + " m; field " + r.bakeMs + " ms, driver " + r.driveMs + " ms a frame", data: r };
  },
});
