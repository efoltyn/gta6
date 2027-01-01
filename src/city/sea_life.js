/* ============================================================
   city/sea_life.js: THE SEA ROUND HIM.

   How a sea animal moves, hunts, flees, bites and dies is not here: that is
   city/wildlife.js (shoals, bow rides, blows), wildlife_shark.js, marine_
   predation.js, marine_frenzy.js and systems/predator.js. Here is only WHO IS
   THERE, and what stands on the bottom.

     STOCK    Frontier's sea had not one animal in it. A sea is too big to
              fill: groups come in past what one can see round the player, each
              kind where it lives (depth of water, warm south or cold north),
              and go when they are far behind. One body a frame, a ceiling.
     BLOOD    whatever bleeds in the water (gore.js goreChumList) is weighed;
              the more of it, the more sharks come, each from out of sight, and
              the ring they make is wildlife_shark.js's. When it is over they
              turn and swim off, and are freed out there. Every city.
     JELLIES  they drift and pulse; the water a swimmer moves moves them; their
              threads sting him; struck they are knocked away, shot they fold
              and go down.
     BOTTOM   weed, kelp, coral, stones, jellyfish, crabs, a wreck here and
              there: pools round the lens, one material, drawn only where one
              looks into the water or is in it.

   CBZ.seaLifeAudit() for a probe.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const PHONE = CBZ.deviceClass === "phone" || !!CBZ.isMobileDevice;
  const CAP = PHONE ? 22 : 40, SHARK_CAP = PHONE ? 4 : 6;
  const FAR = 520, hyp = Math.hypot, rnd = Math.random;

  const F = () => CBZ.frontier || null;
  const live = () => !!(CBZ.game && CBZ.game.mode === "city" && CBZ.waterField && CBZ.city && CBZ.city.arena && CBZ.cityWildlife);
  const under = () => !!(CBZ.cityCameraSubmerged && CBZ.cityCameraSubmerged());
  const seaY = () => (CBZ.SEA_Y != null ? CBZ.SEA_Y : -0.48);
  const shore = (x, z) => CBZ.waterField.shoreAt(x, z);                 // + land, - water
  function depthAt(x, z) { return CBZ.citySeaBedDepthAt ? CBZ.citySeaBedDepthAt(x, z) : Math.max(0, -shore(x, z) * 0.075); }
  function bedY(x, z) { const f = F(); return f && f.bedY ? f.bedY(x, z) : seaY() - depthAt(x, z); }
  // cold water: Frontier's north
  const cold = (x, z) => !!F() && z < -2200;

  /* MAY A BODY BE PUT THERE? Not where he could see it come: past the end of
     the water's own sight when he is in it, else past where anything under a
     surface is drawn at all, or behind him. */
  function unseen(x, z) {
    const c = CBZ.camera && CBZ.camera.position;
    if (!c) return true;
    const d = hyp(x - c.x, z - c.z), end = under() ? Math.max(60, (CBZ.scene.fog && CBZ.scene.fog.far) || 90) * 1.15 + 8 : 240;
    return d > end || (d > 70 && !!CBZ.sightCanSee && !CBZ.sightCanSee(x, seaY(), z, 12));
  }
  function spot(cx, cz, r0, r1, dMin, dMax, ok) {
    for (let k = 0; k < 10; k++) {
      const a = rnd() * 6.283, r = r0 + rnd() * (r1 - r0), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, d = depthAt(x, z);
      if (d < dMin || d > dMax || shore(x, z) > -4 || (ok && !ok(x, z)) || !unseen(x, z)) continue;
      return { x: x, z: z };
    }
    return null;
  }

  // ---- STOCK ---------------------------------------------------------------
  // id, how many together, water from .. to (m), -1 warm 0 any 1 cold, how often, groups at once
  const KIND = [
    ["sardine", PHONE ? 7 : 12, 3, 30, 0, 3, 2], ["fish", PHONE ? 6 : 9, 3, 26, 0, 3, 1],
    ["sea_turtle", 2, 3, 22, -1, 1.7, 1], ["manta_ray", 2, 9, 62, -1, 1.3, 1], ["barracuda", 2, 4, 20, -1, 0.8, 1],
    ["harbor_seal", 4, 2.5, 20, 1, 2.6, 1], ["dolphin", 4, 7, 62, 0, 1.5, 1], ["tuna", 5, 12, 62, 0, 0.9, 1],
    ["marlin", 1, 30, 62, -1, 0.4, 1], ["humpback_whale", 2, 30, 62, 0, 0.8, 1], ["orca", 3, 20, 62, 1, 0.4, 1],
    ["hammerhead_shark", 1, 9, 62, -1, 0.45, 1], ["bull_shark", 1, 3, 14, -1, 0.3, 1], ["great_white_shark", 1, 12, 62, 0, 0.45, 1],
  ];
  // (Gang City's sea is seeded from its table of kinds, where no seal is; this sea can have them: the Ocean game's own body)
  if (CBZ.FRONTIER && CBZ.defineSpecies && CBZ.buildHarborSeal) CBZ.defineSpecies({
    id: "harbor_seal", name: "Harbor Seal", biome: "water", rarity: "common", hp: 70, fur: "Seal Hide", furValue: 60, meat: "Fish Fillet", meatValue: 14,
    herd: [2, 5], spd: 2.2, danger: 0, aquatic: true, scale: 1, color: 0x3c4246, clearance: 6, swimDepth: 0.55, build: function () { return CBZ.buildHarborSeal(); },
  });
  const isShark = (a) => !!(a.species && a.species.aquatic && /shark|megalodon/.test(a.species.id));
  let queue = null;                          // the group being set down: { id, pts, i, herd, then, cook }
  const N = { put: 0, freed: 0, called: 0, left: 0 };

  function put() {
    const q = queue;
    if (q.cook) {                                                                 // (the first of its kind: its body is made first, a couple of milliseconds a frame)
      if (q.cook.next().done) q.cook = null;
      return;
    }
    // (while the body was made he may have turned round to look)
    if (!q.i && !unseen(q.pts[0].x, q.pts[0].z)) { queue = null; return; }
    const p = q.pts[q.i++];
    let a = null;
    try { a = (CBZ.cityWildlifeSpawnHerd(q.id, [p], q.herd || (q.pts.length > 1 ? true : null)) || [])[0]; } catch (e) { queue = null; return; }
    if (a) { a._sea = true; if (!q.herd && a.herd) q.herd = a.herd; if (q.then) q.then(a); N.put++; }
    if (q.i >= q.pts.length) queue = null;
  }
  function group(id, n, at, then) {
    const pts = [at], wide = n > 5 ? 9 : 16;
    for (let k = 0; k < n * 4 && pts.length < n; k++) {
      const x = at.x + (rnd() - 0.5) * wide, z = at.z + (rnd() - 0.5) * wide;
      if (shore(x, z) < -3) pts.push({ x: x, z: z });
    }
    queue = { id: id, pts: pts, i: 0, herd: null, then: then || null, cook: CBZ.marineCook ? CBZ.marineCook(id) : null };
  }
  function stock(px, pz) {
    const L = CBZ.cityWildlife, have = {};
    let n = 0, sharks = 0;
    for (let i = 0; i < L.length; i++) {
      const a = L[i];
      if (!a.species || !a.species.aquatic || a.dead) continue;
      n++; have[a.species.id] = (have[a.species.id] || 0) + 1; if (isShark(a)) sharks++;
    }
    if (n >= CAP) return;
    let sum = 0;
    const can = [], ice = cold(px, pz) ? 1 : -1;
    for (const k of KIND) {
      if (k[4] && k[4] !== ice) continue;
      if ((have[k[0]] || 0) > k[1] * (k[6] - 1) + k[1] * 0.4 || n + k[1] > CAP + 2) continue;
      if (sharks >= 2 && /shark/.test(k[0])) continue;
      if (!(CBZ.WILDLIFE_SPECIES || {})[k[0]]) continue;
      can.push(k); sum += k[5];
    }
    if (!can.length) return;
    let r = rnd() * sum, k = can[0];
    for (const q of can) if ((r -= q[5]) <= 0) { k = q; break; }
    const big = k[0] === "humpback_whale", at = spot(px, pz, big ? 260 : 60, big ? 470 : 340, k[2], k[3]);
    if (at) group(k[0], k[1], at);
  }
  // far behind him, and not in anybody's jaws: gone
  let sweepAt = 0;
  function sweep(all) {
    const L = CBZ.cityWildlife, c = CBZ.camera && CBZ.camera.position;
    if (!c || !L.length) return;
    for (let k = 0; k < 6 && L.length; k++) {
      sweepAt = (sweepAt + 1) % L.length;
      const a = L[sweepAt];
      if (!a || !a.species || !a.species.aquatic || !(a._called || all)) continue;
      const p = a.group.position, d = hyp(p.x - c.x, p.z - c.z);
      if (d < (a._gone ? 200 : FAR) || (d < FAR + 60 && !unseen(p.x, p.z))) continue;
      if (CBZ.cityWildlifeFree && CBZ.cityWildlifeFree(a)) { N.freed++; return; }
    }
  }

  // ---- BLOOD ---------------------------------------------------------------
  /* What is in the water within a shark's scent of him, weighed twice a second.
     It thins with a time constant of three quarters of a minute. */
  const B = { v: 0, x: 0, z: 0, dry: 0, next: 0 };
  function wanted() { return B.v < 0.6 ? 0 : B.v < 5 ? 1 : B.v < 12 ? 2 : B.v < 22 ? 3 : B.v < 36 ? 4 : B.v < 55 ? 5 : 6; }
  function smell(px, pz, dt) {
    const L = CBZ.goreChumList ? CBZ.goreChumList() : null;
    let s = 0, x = 0, z = 0;
    if (L) for (let i = 0; i < L.length; i++) {
      const c = L[i];
      if (!c || hyp(c.x - px, c.z - pz) > 260) continue;
      s += c.strength; x += c.x * c.strength; z += c.z * c.strength;
    }
    B.v = Math.min(80, B.v * Math.exp(-dt / 45) + s * dt);
    if (s > 0.02) { B.x = x / s; B.z = z / s; B.dry = 0; } else B.dry += dt;
  }
  function call(dt) {
    const L = CBZ.cityWildlife;
    const over = B.dry > 9 || B.v < 0.3;
    let n = 0;
    for (let i = 0; i < L.length; i++) {
      const a = L[i];
      if (a.dead || !isShark(a) || a.ridden || a.tamed) continue;
      const p = a.group.position;
      // (it was called by this blood: it has the scent from wherever it was put down, a small shark too)
      if (a._called && a._shark && a._shark.opts && a._shark.opts.chumR < 420) a._shark.opts.chumR = 420;
      if (over && a._called && !a._gone && !a._seizing) {
        const c = CBZ.player.pos;
        if (CBZ.sharkLeave && CBZ.sharkLeave(a, Math.atan2(p.z - c.z, p.x - c.x) + (rnd() - 0.5) * 0.7, 45)) { a._gone = true; N.left++; }
      }
      if (!a._gone && hyp(p.x - B.x, p.z - B.z) < 300) n++;
    }
    B.next -= dt;
    if (over || queue || B.next > 0 || n >= Math.min(SHARK_CAP, wanted())) return;
    const at = spot(B.x, B.z, 90, 300, 2.6, 62);
    if (!at) return;
    const d = depthAt(at.x, at.z), r = rnd();
    const id = d < 8 ? "bull_shark" : cold(at.x, at.z) || r < 0.45 ? "great_white_shark" : r < 0.75 ? "hammerhead_shark" : "bull_shark";
    if (!(CBZ.WILDLIFE_SPECIES || {})[id]) return;
    B.next = 3 + rnd() * 5;
    group(id, 1, at, function (a) {
      a._called = true; a.hunger = 0.85; N.called++;
      a.heading = a.faceH = Math.atan2(B.z - at.z, B.x - at.x);
      if (CBZ.faceAnimalHeading) CBZ.faceAnimalHeading(a.group, a.heading);
    });
  }

  // ---- THE BOTTOM ------------------------------------------------------------
  const REACH = PHONE ? 46 : 66, CELL = PHONE ? 7.5 : 6.5;
  const U = { uSeaT: { value: 0 }, uSeaReach: { value: REACH } };
  let mat = null, P = null, root = null, lastX = 1e9, lastZ = 1e9, laid = -1;
  function material() {
    if (mat) return mat;
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    m.name = "sea bottom";
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uSeaT = U.uSeaT; sh.uniforms.uSeaReach = U.uSeaReach;
      // it sways by its height; and towards the end of the pool it stands lower, down to nothing in the blue
      sh.vertexShader = "attribute float aSway;\nuniform float uSeaT;\nuniform float uSeaReach;\n" + sh.vertexShader.replace("#include <begin_vertex>", [
        "#include <begin_vertex>",
        "#ifdef USE_INSTANCING",
        "{ vec3 io = instanceMatrix[3].xyz; float ph = io.x * 0.31 + io.z * 0.23;",
        "  float w = aSway * aSway;",
        "  transformed.x += w * (0.20 * sin(uSeaT * 0.9 + ph + position.y * 1.6) + 0.07 * sin(uSeaT * 2.1 + ph * 2.0 + position.y * 3.0));",
        "  transformed.z += w * 0.14 * cos(uSeaT * 0.7 + ph * 1.3 + position.y * 1.3);",
        "  transformed *= 1.0 - smoothstep(uSeaReach * 0.72, uSeaReach * 0.96, distance(cameraPosition.xz, io.xz)); }",
        "#endif"].join("\n"));
    };
    m.customProgramCacheKey = function () { return "sea-bottom-1"; };
    mat = CBZ.waterCausticMaterial ? CBZ.waterCausticMaterial(m) : m;
    return mat;
  }
  // a shape is built of rings along a line: [x, y, z, radius], coloured from foot to tip
  function Shape() {
    const V = [], K = [], S = [], I = [];
    return {
      tube: function (pts, sides, c0, c1, sway, flat) {
        const b = V.length / 3;
        pts.forEach(function (p, i) {
          const t = i / (pts.length - 1);
          for (let s = 0; s < sides; s++) {
            const a = s / sides * 6.283;
            V.push(p[0] + Math.cos(a) * p[3], p[1] + (flat ? Math.sin(a) * p[3] * flat : 0), p[2] + Math.sin(a) * p[3] * (flat ? 0 : 1));
            K.push(c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t); S.push(sway ? t : 0);
          }
        });
        for (let i = 0; i + 1 < pts.length; i++) for (let s = 0; s < sides; s++) {
          const a = b + i * sides + s, q = b + i * sides + (s + 1) % sides;
          I.push(a, a + sides, q, q, a + sides, q + sides);
        }
      },
      blade: function (x, z, dx, dz, h, w, c0, c1) {
        const b = V.length / 3, n = 4, nx = -dz, nz = dx;
        for (let i = 0; i <= n; i++) {
          const t = i / n, e = w * (1 - t * t * 0.92) * (0.55 + 0.45 * Math.sin(t * 9 + x * 7)), l = t * t * h * 0.32;
          for (const s of [-1, 1]) {
            V.push(x + dx * l + nx * e * s, h * t, z + dz * l + nz * e * s);
            K.push(c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t); S.push(t);
          }
          if (i < n) { const a = b + i * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
        }
      },
      lump: function (x, y, z, rx, ry, rz, rough, c0, c1) {
        const b = V.length / 3, R = 5, C = 8;
        for (let i = 0; i <= R; i++) for (let j = 0; j < C; j++) {
          const v = i / R * 1.72, a = j / C * 6.283, h = CBZ.hash01 ? CBZ.hash01(i * 7 + x * 31, (i ? j : 0) * 13 + z * 17, 5) : 0.5, k = 1 + (h - 0.5) * rough, s = Math.sin(v);
          V.push(x + Math.cos(a) * s * rx * k, y + Math.cos(v) * ry * k, z + Math.sin(a) * s * rz * k);
          const t = Math.max(0, Math.cos(v)); K.push(c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t); S.push(0);
        }
        for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) { const q = b + i * C + j, w = b + i * C + (j + 1) % C; I.push(q, w, q + C, w, w + C, q + C); }
      },
      strip: function (rows, c0, c1) {                                            // rows of two points: a sheet
        const b = V.length / 3;
        rows.forEach(function (r, i) { const t = i / (rows.length - 1); for (const p of r) { V.push(p[0], p[1], p[2]); K.push(c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t); S.push(0); } });
        for (let i = 0; i + 1 < rows.length; i++) { const a = b + i * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      },
      done: function () {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(V, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(K, 3)); g.setAttribute("aSway", new THREE.Float32BufferAttribute(S, 1));
        g.setIndex(I); g.computeVertexNormals(); return g;
      },
    };
  }
  const H = (a, b, s) => (CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5);
  // slow blotches over the bottom: where a meadow, a reef or a field of stones is
  function patch(x, z, s, salt) {
    x /= s; z /= s; const i = Math.floor(x), j = Math.floor(z), sm = (t) => t * t * (3 - 2 * t), u = sm(x - i), v = sm(z - j);
    return (H(i, j, salt) * (1 - u) + H(i + 1, j, salt) * u) * (1 - v) + (H(i, j + 1, salt) * (1 - u) + H(i + 1, j + 1, salt) * u) * v;
  }
  const SHAPES = {
    weed: function () {
      const g = Shape(), lo = [0.035, 0.06, 0.02], hi = [0.16, 0.24, 0.06];
      for (let i = 0; i < 13; i++) { const a = i * 2.4, r = 0.09 + 0.05 * i; g.blade(Math.cos(a) * r, Math.sin(a) * r, Math.cos(a), Math.sin(a), 0.62 + 0.38 * H(i, 1, 9), 0.035, lo, hi); }
      return g.done();
    },
    kelp: function () {
      const g = Shape(), lo = [0.05, 0.05, 0.015], hi = [0.2, 0.17, 0.04];
      for (let i = 0; i < 4; i++) {
        const a = i * 1.7, x = Math.cos(a) * 0.09 * i, z = Math.sin(a) * 0.09 * i, h = 0.75 + 0.25 * H(i, 2, 9);
        g.tube([[x, 0, z, 0.012], [x + 0.02, h * 0.4, z, 0.01], [x, h * 0.75, z + 0.02, 0.008], [x + 0.02, h, z, 0.004]], 3, lo, hi, true);
        for (let k = 1; k < 11; k++) {                                            // its leaves, off the stem, turn round it
          const y = h * (0.06 + 0.092 * k), q = k * 2.4 + i, c = Math.cos(q), n = Math.sin(q); g.tube([[x, y, z, 0.006], [x + c * 0.1, y + 0.035, z + n * 0.1, 0.042], [x + c * 0.23, y + 0.075, z + n * 0.23, 0.034], [x + c * 0.36, y + 0.07, z + n * 0.36, 0.004]], 3, lo, hi, false);
        }
      }
      // the leaves go with the stem: sway is the height of a point
      const G = g.done(), p = G.attributes.position, s = G.attributes.aSway; for (let i = 0; i < p.count; i++) s.setX(i, Math.min(1, Math.max(0, p.getY(i)))); return G;
    },
    horn: function () {                                                           // staghorn: a bush of forked arms
      const g = Shape(), lo = [0.42, 0.36, 0.28], hi = [0.95, 0.9, 0.78];
      for (let i = 0; i < 8; i++) {
        const a = i * 0.785 + H(i, 3, 4) * 0.6, o = 0.18 + 0.32 * H(i, 4, 4), h = 0.45 + 0.4 * H(i, 5, 4), mx = Math.cos(a) * o * 0.6, mz = Math.sin(a) * o * 0.6;
        g.tube([[0, 0, 0, 0.07], [mx, h * 0.5, mz, 0.05], [Math.cos(a) * o, h, Math.sin(a) * o, 0.022]], 5, lo, hi);
        for (const q of [-0.7, 0.7]) g.tube([[mx, h * 0.5, mz, 0.04], [mx + Math.cos(a + q) * 0.2, h * 0.5 + 0.22, mz + Math.sin(a + q) * 0.2, 0.018]], 4, lo, hi);
      }
      return g.done();
    },
    dome: function () {                                                           // brain coral, two sponges, a fan
      const g = Shape();
      g.lump(0, 0, 0, 0.5, 0.42, 0.46, 0.14, [0.36, 0.33, 0.24], [0.92, 0.84, 0.6]);
      g.lump(0.55, 0, 0.2, 0.24, 0.2, 0.24, 0.2, [0.36, 0.33, 0.24], [0.92, 0.84, 0.6]);
      for (const p of [[-0.5, 0.25, 0.5], [-0.62, 0.02, 0.36], [-0.4, 0.05, 0.3]]) g.tube([[p[0], 0, p[1], 0.07], [p[0], p[2] * 0.6, p[1], 0.1], [p[0], p[2], p[1], 0.085], [p[0], p[2] * 0.7, p[1], 0.05]], 7, [0.5, 0.3, 0.4], [1, 0.8, 0.6]);
      return g.done();
    },
    stone: function () {
      const g = Shape(), lo = [0.09, 0.09, 0.075], hi = [0.24, 0.25, 0.2];
      g.lump(0, 0, 0, 0.8, 0.5, 0.62, 0.5, lo, hi); g.lump(0.85, -0.02, 0.35, 0.4, 0.28, 0.42, 0.6, lo, hi); g.lump(-0.55, -0.02, 0.7, 0.3, 0.2, 0.26, 0.6, lo, hi);
      return g.done();
    },
    jelly: function () {
      const g = Shape(), lo = [0.55, 0.38, 0.5], hi = [0.95, 0.86, 0.95];
      g.tube([[0, 0.0, 0, 0.2], [0, 0.04, 0, 0.235], [0, 0.12, 0, 0.2], [0, 0.18, 0, 0.12], [0, 0.205, 0, 0.005]], 12, lo, hi);
      for (let i = 0; i < 4; i++) { const a = i * 1.57, x = Math.cos(a) * 0.05, z = Math.sin(a) * 0.05; g.tube([[x, 0.1, z, 0.035], [x * 1.4, -0.12, z * 1.4, 0.03], [x, -0.32, z, 0.006]], 4, hi, lo); }
      for (let i = 0; i < 9; i++) { const a = i * 0.698, x = Math.cos(a) * 0.21, z = Math.sin(a) * 0.21; g.tube([[x, 0.01, z, 0.006], [x * 0.9 + 0.03, -0.3, z * 0.9, 0.004], [x * 1.05, -0.72 - 0.2 * H(i, 6, 2), z * 1.05 + 0.03, 0.002]], 3, hi, lo); }
      const G = g.done(), p = G.attributes.position, s = G.attributes.aSway; for (let i = 0; i < p.count; i++) s.setX(i, Math.min(1, Math.max(0, -p.getY(i)))); return G;
    },
    crab: function () {
      const g = Shape(), lo = [0.24, 0.08, 0.04], hi = [0.62, 0.26, 0.12];
      g.lump(0, 0.05, 0, 0.09, 0.035, 0.065, 0.1, lo, hi);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i++) { const z = -0.045 + i * 0.03, o = (i - 1.5) * 0.03; g.tube([[s * 0.07, 0.05, z, 0.009], [s * 0.14, 0.085, z + o, 0.008], [s * 0.19, 0, z + o * 1.8, 0.003]], 3, hi, lo); }
        g.tube([[s * 0.06, 0.05, 0.05, 0.011], [s * 0.11, 0.06, 0.11, 0.012], [s * 0.075, 0.06, 0.15, 0.024], [s * 0.03, 0.055, 0.17, 0.004]], 5, hi, lo);
        g.tube([[s * 0.022, 0.07, 0.06, 0.004], [s * 0.024, 0.1, 0.068, 0.007]], 4, lo, lo);
      }
      return g.done();
    },
    // a fishing boat that went down: open ribs along one side, the wheelhouse stove in, the mast across the deck
    wreck: function () {
      const g = Shape(), lo = [0.10, 0.085, 0.06], hi = [0.27, 0.19, 0.11], ST = [[-8, 1.7, 1.9], [-5, 2.5, 1.7], [0, 2.7, 1.7], [4, 2.3, 2.1], [7, 1.2, 2.8], [8.6, 0.12, 3.3]];
      const side = function (s, z0, z1, top) {
        for (let i = 0; i + 1 < ST.length; i++) {
          const a = ST[i], b = ST[i + 1]; if (a[0] < z0 || b[0] > z1) continue;
          for (let k = 0; k < 4; k++) {                                            // four strakes from the keel to the rail, each a flat plank
            const f = (t, q) => [s * q[1] * Math.pow(t, 0.55), t * q[2], q[0]], t0 = k / 4, t1 = (k + 0.94) / 4; if (t1 > top) continue;
            const c = [f(t0, a), f(t1, a), f(t0, b), f(t1, b)];
            g.tube([[c[0][0], c[0][1], c[0][2], 0.03], [c[2][0], c[2][1], c[2][2], 0.03]], 4, lo, hi); quad(g, c, lo, hi);
          }
        }
      };
      side(-1, -9, 9, 1); side(1, -9, -4, 1); side(1, 3, 9, 1); side(1, -5, 4, 0.5);
      for (let z = -7; z < 6.5; z += 1.15) for (const s of [-1, 1]) { const w = 2.6 - Math.max(0, z - 1) * 0.28 - Math.max(0, -z - 4) * 0.3; g.tube([[0, 0.05, z, 0.09], [s * w * 0.6, 0.5, z, 0.08], [s * w, 1.4, z, 0.07], [s * w * 1.02, s > 0 ? 1.55 : 1.9, z, 0.05]], 4, lo, hi); }
      quad(g, [[-2.3, 1.45, -7.6], [-2.3, 1.45, -1.5], [1.4, 1.45, -7.6], [0.9, 1.45, -1.5]], lo, hi);
      for (const w of [[[-1.2, 1.5, 0.5], [-1.2, 3.7, 0.3], [-1.2, 1.5, 2.9], [-1.2, 3.9, 2.8]], [[-1.2, 1.5, 2.9], [-1.2, 3.0, 2.8], [1.1, 1.5, 2.9], [1.1, 2.6, 2.8]], [[-1.4, 3.9, 0.2], [-1.4, 3.95, 3.1], [0.7, 3.2, 0.2], [0.9, 3.0, 3.1]]]) quad(g, w, lo, hi);
      g.tube([[-0.4, 1.4, -0.4, 0.13], [2.4, 3.2, -3.4, 0.11], [5.2, 1.5, -6.5, 0.07]], 6, lo, hi); g.tube([[0, 0.02, -8.4, 0.14], [0, 0.02, 7.4, 0.14], [0, 3.2, 8.7, 0.1]], 5, lo, hi);
      return g.done();
    },
  };
  function quad(g, c, lo, hi) {
    const mid = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const n = 4, rows = []; for (let i = 0; i <= n; i++) rows.push([mid(c[0], c[1], i / n), mid(c[2], c[3], i / n)]);
    g.strip(rows, lo, hi);
  }

  const tmp = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), col = new THREE.Color();
  const MAX = PHONE ? { weed: 190, kelp: 40, horn: 40, dome: 40, stone: 60 } : { weed: 420, kelp: 90, horn: 90, dome: 90, stone: 110 };
  const JN = PHONE ? 7 : 12, CN = 9;
  const jel = [], crb = [];
  let wrecks = null, making = null;
  function* build() {
    const out = {};
    root = new THREE.Group(); root.name = "sea bottom"; root.userData.dynamic = true; root.visible = false;
    for (const k of ["weed", "kelp", "horn", "dome", "stone", "jelly", "crab", "wreck"]) {
      const n = MAX[k] || (k === "jelly" ? JN : k === "crab" ? CN : 1), im = new THREE.InstancedMesh(SHAPES[k](), material(), n);
      im.name = "sea " + k; im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false; im.userData.dynamic = true;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, col.setRGB(1, 1, 1));
      out[k] = im; root.add(im); yield;
    }
    wrecks = wreckSpots(); yield;
    CBZ.city.arena.root.add(root);
    P = out;
  }
  function add(k, x, y, z, yaw, sx, sy, r, g, b, tilt) {
    const im = P[k]; if (im.count >= im.instanceMatrix.count) return;
    q4.setFromEuler(e3.set(tilt || 0, yaw, (tilt || 0) * 0.6)); im.setMatrixAt(im.count, tmp.compose(v3.set(x, y, z), q4, s3.set(sx, sy, sx))); im.setColorAt(im.count, col.setRGB(r, g, b)); im.count++;
  }
  const _sh = {};
  const PAINT = [[0.85, 0.42, 0.34], [0.95, 0.72, 0.36], [0.72, 0.5, 0.78], [0.9, 0.86, 0.74], [0.5, 0.66, 0.42]];
  function dress(cx, cz) {
    for (const k of ["weed", "kelp", "horn", "dome", "stone"]) P[k].count = 0;
    const i0 = Math.floor((cx - REACH) / CELL), i1 = Math.floor((cx + REACH) / CELL), j0 = Math.floor((cz - REACH) / CELL), j1 = Math.floor((cz + REACH) / CELL), ice = cold(cx, cz), land = F();
    // (from the middle outwards, so that a full pool leaves out what is far)
    const mid = (i0 + i1) >> 1, mjd = (j0 + j1) >> 1, R = Math.max(i1 - mid, mid - i0, j1 - mjd, mjd - j0);
    for (let ring = 0; ring <= R; ring++) for (let i = mid - ring; i <= mid + ring; i++) for (let j = mjd - ring; j <= mjd + ring; j += (i === mid - ring || i === mid + ring || !ring) ? 1 : ring * 2) {
      const x0 = i * CELL, z0 = j * CELL;
      if ((x0 - cx) * (x0 - cx) + (z0 - cz) * (z0 - cz) > REACH * REACH) continue;
      const s = shore(x0, z0); if (s > -1.5) continue;
      const d = depthAt(x0, z0); if (d > 40) continue;
      // (where waves break nothing takes root, and the sand is clean till past them)
      const wave = CBZ.shoreAt && CBZ.shoreAt(x0, z0, _sh).e0 > 0.12 ? 1.4 : 0;
      const meadow = land && land.meadowAt ? land.meadowAt(x0, z0) : patch(x0, z0, 38, 71), reef = patch(x0, z0, 46, 83), rough = patch(x0, z0, 52, 97);
      const at = function (n) { return [x0 + H(i, j, 200 + n) * CELL, z0 + H(i, j, 300 + n) * CELL]; };
      if (d > 0.9 + wave && d < 17 && meadow > 0.5) for (let n = 0; n < (meadow > 0.62 ? 5 : 3); n++) {
        const p = at(n), h = (0.45 + 0.7 * H(i, j, 400 + n)) * Math.min(1, d / 2), g = 0.75 + 0.5 * H(i, j, 500 + n);
        add("weed", p[0], bedY(p[0], p[1]) - 0.05, p[1], n + i, 1 + H(i, j, 520 + n), h * 1.5, g * 0.9, g, g * 0.8);
      }
      if (d > 5 && d < 20 && meadow < 0.46 && rough > 0.5 && (ice || rough > 0.6) && H(i, j, 610) < 0.7) {
        const p = at(11), h = Math.min(d - 1.2, 3.5 + 6 * H(i, j, 620)); add("kelp", p[0], bedY(p[0], p[1]) - 0.1, p[1], j, 1.6 + h * 0.18, h, 1, 1, 1);
      }
      if (!ice && d > 1.8 + wave && d < 21 && reef > 0.58) for (let n = 0; n < 2; n++) {
        const p = at(20 + n), c = PAINT[(H(i, j, 700 + n) * 5) | 0], w = 0.55 + 0.9 * H(i, j, 710 + n), f = 1 - Math.min(0.55, d / 34);
        add(H(i, j, 720 + n) < 0.5 ? "horn" : "dome", p[0], bedY(p[0], p[1]) - 0.06, p[1], H(i, j, 730 + n) * 6.28, w, w * (0.8 + 0.5 * H(i, j, 740 + n)), c[0] * f, c[1] * f, c[2] * f);
      }
      if (d > wave * 1.6 && (rough > 0.55 || reef > 0.6) && H(i, j, 800) < 0.42) {
        const p = at(30), w = 0.35 + 1.5 * Math.pow(H(i, j, 810), 3), g = 0.8 + 0.5 * H(i, j, 820); add("stone", p[0], bedY(p[0], p[1]) - 0.12 * w, p[1], H(i, j, 830) * 6.28, w, w * (0.7 + 0.6 * H(i, j, 840)), g, g, g * 0.95, 0.12);
      }
    }
    for (const k of ["weed", "kelp", "horn", "dome", "stone"]) { const im = P[k]; im.visible = im.count > 0; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; }
  }
  /* JELLYFISH: they hang in the water, open and close, rise on the stroke and
     drift with the current. A body going past takes them along with its water.
     Their threads sting what touches them (the bell does not): it costs him a
     little, he snatches the limb back and is off them. For guns and fists each
     is a record on CBZ.cityWildlife, as a crow is (world/wildnature.js). */
  const cur = { x: 0, z: 0 }, LOW = 0.86;                                       // LOW: how far the threads hang, for a size of 1
  const JELLY = { id: "jellyfish", name: "Jellyfish", rarity: "common", biome: "sea", hp: 14, spd: 0.1, danger: 0, scale: 0.5, respawn: false };
  const STING = 7, STING_SFX = { volume: 0.3, pitch: 1.5 };
  const him = { x: 0, z: 0, y: 0, vx: 0, vy: 0, vz: 0, on: false, in: false }, TIP = ["la", "ra", "ll", "rl"], hitP = { k: -1 };
  let sore = 0, stings = 0, roll = 0;
  function jellyRec(o) {
    const g = new THREE.Group();                                                // (never drawn: it tells the guns where)
    const r = { animal: true, external: true, kind: "jellyfish", species: JELLY, dead: false, hp: JELLY.hp, maxHp: JELLY.hp, ko: 0, escaped: false, state: "drift", alarm: 0, pos: { x: 0, y: 0, z: 0 }, group: g, _hitY: 1.05, _hitX: 0, _hitZ: 0 };
    r.onShot = function (hit, w) {
      if (r.dead) return { head: false, down: false, dmg: 0 };
      const d = Math.max(1, Math.round((w && w.damage) || 10)), p = CBZ.player.pos;
      let x = hit && hit.dir ? hit.dir.x : o.x - p.x, z = hit && hit.dir ? hit.dir.z : o.z - p.z; const l = hyp(x, z) || 1;
      o.vx += x / l * 1.3; o.vz += z / l * 1.3; o.vy -= 0.2; o.hit = 1;
      r.hp -= d; if (r.hp <= 0) { r.dead = true; r.state = "dead"; }
      return { head: false, down: r.dead, dmg: d };
    };
    return r;
  }
  // where he is and how he goes through the water
  function swimmer(dt) {
    const P = CBZ.player, p = P && P.pos, ch = CBZ.playerChar;
    him.in = !!(p && ch && ch.parts && ch.low && !P.dead && CBZ.citySwimming && CBZ.citySwimming());
    if (!him.in) { him.on = false; return; }
    const ok = him.on && dt > 0 && hyp(p.x - him.x, p.z - him.z) < 14 * dt + 0.05;
    him.vx = ok ? (p.x - him.x) / dt : 0; him.vy = ok ? (p.y - him.y) / dt : 0; him.vz = ok ? (p.z - him.z) / dt : 0;
    him.x = p.x; him.y = p.y; him.z = p.z; him.on = true;
  }
  // his limbs against one jellyfish: 0 nothing, 1 the bell, 2 the threads (hitP: with which limb)
  function touches(o) {
    const ch = CBZ.playerChar, w = o.w; let best = 0;
    for (let i = 0; i < 9; i++) {
      const j = i < 4 ? ch.low[TIP[i]] : i < 8 ? ch.parts[TIP[i - 4]] : ch.neck; if (!j) continue;
      const e = j.matrixWorld.elements, l = i < 4 ? 0.28 : 0.05;                  // (below the elbow and the knee: the middle of the forearm, of the shin)
      const x = e[12] - e[4] * l - o.x, y = e[13] - e[5] * l - o.y, z = e[14] - e[6] * l - o.z, r = 0.235 * w + 0.17;
      if (x * x + z * z > r * r || y > 0.2 * w + 0.15 || y < -LOW * w - 0.1) continue;
      const k = y < 0.16 * w ? 2 : 1; if (k > best) { best = k; hitP.k = i < 8 ? i & 3 : -1; }
    }
    return best;
  }
  function jelly(o, dt) {
    if (o.hit > 0) o.hit = Math.max(0, o.hit - dt * 1.6);
    if (him.in) {
      const x = o.x - him.x, z = o.z - him.z, y = o.y - him.y - 0.9, d = Math.sqrt(x * x + y * y + z * z);
      if (d < 2.6) {
        const k = (1 - d / 2.6) * (1 - d / 2.6) * (x * him.vx + z * him.vz > 0 ? 0.8 : 3) * dt;      // (a little pushed ahead of him, and drawn along behind)
        o.vx += him.vx * k; o.vz += him.vz * k; o.vy += Math.max(-1, Math.min(1, him.vy)) * k * 0.5;
        const t = touches(o);
        if (t) {
          const l = hyp(x, z) || 1, nx = x / l, nz = z / l; o.vx += nx * 2.2 * dt; o.vz += nz * 2.2 * dt;
          if (t === 2 && !o.rec.dead && !(sore > 0) && !(CBZ.game.invuln > 0) && !(CBZ.predatorSeized && CBZ.predatorSeized(CBZ.player))) {
            sore = 2.2; stings++;
            if (CBZ.cityHurtPlayer) CBZ.cityHurtPlayer(STING, o.x, o.z, "stung by a jellyfish", false, null, true);
            if (CBZ.citySwimShove) CBZ.citySwimShove(-nx * 1.9, 0.25, -nz * 1.9);
            if (CBZ.citySwimFlinch) CBZ.citySwimFlinch(hitP.k);
            if (CBZ.sfx) CBZ.sfx("hit", STING_SFX);
          }
        }
      }
    }
    const f = Math.exp(-1.5 * dt); o.vx *= f; o.vy *= f; o.vz *= f;
  }
  function drift(c, dt, t) {
    const im = P.jelly, W = CBZ.cityWildlife; im.count = 0;
    swimmer(dt); if (sore > 0) sore -= dt;
    const look = (++roll & 63) === 1;
    for (let i = 0; i < JN; i++) {
      let o = jel[i];
      if (!o) { o = jel[i] = { x: 1e9, y: 0, z: 0, w: 0.7 + 1.1 * H(i, 1, 41), h: H(i, 2, 41) * 6.28, c: i % 3, vx: 0, vy: 0, vz: 0, hit: 0, sag: 0, lv: 1, top: 0, rec: null }; o.rec = jellyRec(o); }
      if (look && W && W.length && W.indexOf(o.rec) < 0) W.push(o.rec);           // (a new world is a new list; an empty one is still to be stocked)
      const dx = o.x - c.x, dz = o.z - c.z, g = o.rec.group;
      if (dx * dx + dz * dz > REACH * REACH) {                                      // (set down at the end of the pool, where it has no size yet)
        const a = H(i, (t * 7) | 0, 43) * 6.283, x = c.x + Math.cos(a) * REACH * 0.95, z = c.z + Math.sin(a) * REACH * 0.95, d = depthAt(x, z);
        if (d < 3.5) { o.x = 1e9; g.visible = false; continue; }
        o.x = x; o.z = z; 
        // (every other one hangs just under the surface, where people swim: the threads are what one meets)
        o.lv = i & 1 ? 1.4 + H(i, (t * 3) | 0, 44) * Math.min(9, d - 2.4) : 0.3 + 0.45 * H(i, (t * 3) | 0, 44); o.top = seaY(); o.y = o.top - o.lv;
        o.vx = o.vy = o.vz = o.hit = o.sag = 0; o.rec.dead = false; o.rec.hp = JELLY.hp; o.rec.state = "drift";
      }
      if (roll % JN === i) o.top = CBZ.citySeaHeightAt ? Math.min(seaY() + 0.2, CBZ.citySeaHeightAt(o.x, o.z)) : seaY();
      const dead = o.rec.dead; if (dead) o.sag = Math.min(1, o.sag + dt / 1.6);
      if (CBZ.waterField.currentAt) CBZ.waterField.currentAt(o.x, o.z, t, cur);
      jelly(o, dt);
      // alive it beats; struck it shuts tight for a moment; dead the bell folds in and it goes down to lie there
      const beat = (1 - o.sag) * (1 - 0.7 * o.hit), s = Math.sin(t * (1.9 - o.w * 0.5) + o.h) * beat, k = (1 + 0.16 * s) * (1 - 0.28 * o.hit) * (1 - 0.34 * o.sag), bed = bedY(o.x, o.z);
      const lie = dead && o.y < bed + 0.35 * o.w, still = lie ? 0 : 1;
      o.x += (cur.x * 0.6 + Math.sin(o.h) * 0.05 + o.vx) * dt * still; o.z += (cur.z * 0.6 + Math.cos(o.h) * 0.05 + o.vz) * dt * still;
      o.y += dead ? (lie ? 0 : (-0.42 * o.sag + o.vy) * dt) : ((s < 0 ? 0.13 : -0.13) * o.w * beat + (o.top - o.lv - o.y) * 0.12 + o.vy) * dt;
      o.y = Math.min(o.top - 0.15 - 0.26 * o.w, Math.max(bed + (dead ? 0.3 * o.w : 1.2), o.y));
      const n = im.count++;
      q4.setFromEuler(e3.set(0.16 * Math.sin(t * 0.3 + o.h) * (1 - o.sag) + Math.max(-0.7, Math.min(0.7, o.vz * 0.45)) + 1.1 * o.sag, o.h, 0.16 * Math.cos(t * 0.25 + o.h) * (1 - o.sag) - Math.max(-0.7, Math.min(0.7, o.vx * 0.45)), "XZY")); e3.order = "XYZ";
      im.setMatrixAt(n, tmp.compose(v3.set(o.x, o.y, o.z), q4, s3.set(o.w * k, o.w * (1.12 - 0.12 * s) * (1 - 0.3 * o.sag), o.w * k)));
      const b = 1 - 0.35 * o.sag;
      im.setColorAt(n, o.c === 0 ? col.setRGB(b, 0.62 * b, 0.72 * b) : o.c === 1 ? col.setRGB(0.75 * b, 0.85 * b, b) : col.setRGB(b, 0.86 * b, 0.66 * b));
      g.visible = true; g.position.set(o.x, o.y + 0.1 * o.w - 1.05, o.z); o.rec.pos.x = o.x; o.rec.pos.y = o.y; o.rec.pos.z = o.z;
    }
    im.visible = im.count > 0; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
  }
  // for a probe: the nearest living one set down here
  CBZ.seaLifeJelly = function (x, y, z) {
    let best = null, bd = Infinity; for (const o of jel) { const d = o.rec.dead ? 1e12 : hyp(o.x - x, o.z - z); if (d < bd) { bd = d; best = o; } }
    if (best) { best.x = x; best.y = y; best.z = z; best.lv = Math.max(0.3, best.top - y); best.vx = best.vy = best.vz = 0; } return best;
  };
  // crabs: on the sand at the water's edge and in the shallows; sideways, in starts, away from a foot
  function scuttle(c, dt, t) {
    const im = P.crab, pp = CBZ.player.pos; im.count = 0;
    for (let i = 0; i < CN; i++) {
      let o = crb[i]; if (!o) o = crb[i] = { x: 1e9, z: 0, a: 0, v: 0, t: 0, n: 0 };
      if (hyp(o.x - c.x, o.z - c.z) > 40) {
        const a = H(i, ++o.n, 51) * 6.283, r = 27 + 11 * H(i, o.n, 52), x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, s = shore(x, z);
        if (s > 3.5 || s < -9 || (CBZ.cityWaterAt && s < 0 && !CBZ.cityWaterAt(x, z)) || (CBZ.mansionLand && CBZ.mansionLand(x, z))) { o.x = 1e9; continue; }
        o.x = x; o.z = z; o.a = a; o.v = 0; o.t = 1;
      }
      const dx = o.x - pp.x, dz = o.z - pp.z, d = hyp(dx, dz);
      if ((o.t -= dt) <= 0) { o.t = 0.4 + 2.6 * H(i, (t * 9) | 0, 53); o.v = o.v ? 0 : 0.35; if (o.v) o.a += (H(i, (t * 5) | 0, 54) - 0.5) * 3; }
      if (d < 3.2) { o.v = 1.7; o.t = 0.5; o.a = Math.atan2(dz, dx) + (H(i, 1, 55) - 0.5); }
      const nx = o.x + Math.cos(o.a) * o.v * dt, nz = o.z + Math.sin(o.a) * o.v * dt, s = shore(nx, nz);
      if (s > 4 || s < -10 || (CBZ.mansionLand && CBZ.mansionLand(nx, nz))) { o.a += 2.4; o.v = 0; } else { o.x = nx; o.z = nz; }
      const y = shore(o.x, o.z) < 0 ? bedY(o.x, o.z) : Math.max(bedY(o.x, o.z), CBZ.floorAt ? CBZ.floorAt(o.x, o.z) : 0), n = im.count++;
      q4.setFromEuler(e3.set(0, -o.a, o.v ? 0.08 * Math.sin(t * 26 + i) : 0));
      const w = 0.42 + 0.34 * H(i, 3, 56); im.setMatrixAt(n, tmp.compose(v3.set(o.x, y + 0.01, o.z), q4, s3.set(w, w, w))); im.setColorAt(n, col.setRGB(1, 1, 1));
    }
    im.visible = im.count > 0; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
  }
  // where boats have gone down: a handful of places off this coast, the same ones for ever
  function wreckSpots() {
    const W = [], T = CBZ.city.arena.mapTerrain, b = T && T.bounds; if (!b) return W;
    for (let i = 0; i < 900 && W.length < 9; i++) {
      const x = b.minX + (b.maxX - b.minX) * H(i, 11, 61), z = b.minZ + (b.maxZ - b.minZ) * H(i, 12, 61), s = shore(x, z);
      if (s > -70 || s < -210 || W.some((w) => hyp(w.x - x, w.z - z) < 900)) continue;
      W.push({ x: x, z: z, a: H(i, 13, 61) * 6.28, h: 0.22 + 0.35 * H(i, 14, 61) });
    }
    return W;
  }
  /* ONE CANNOT SWIM THROUGH HER: her two sides plank by plank (the starboard
     one stove in amidships, down to where one swims in), her keel, the wheel-
     house and the stem. In the world's own boxes, once for every wreck. */
  const setWreck = (w) => { q4.setFromEuler(e3.set(w.h * 0.3, w.a, w.h, "YXZ")); e3.order = "XYZ"; return tmp.compose(v3.set(w.x, bedY(w.x, w.z) - 0.55, w.z), q4, s3.set(1.25, 1.25, 1.25)); };
  function solid(w) {
    if (!CBZ.colliders || w.solid) return; w.solid = true;
    const box = function (x0, x1, y0, y1, z0, z1) {
      const b = { minX: 1e9, maxX: -1e9, minZ: 1e9, maxZ: -1e9, y0: 1e9, y1: -1e9, seaWreck: true };
      for (let i = 0; i < 8; i++) { v3.set(i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0).applyMatrix4(tmp); b.minX = Math.min(b.minX, v3.x); b.maxX = Math.max(b.maxX, v3.x); b.minZ = Math.min(b.minZ, v3.z); b.maxZ = Math.max(b.maxZ, v3.z); b.y0 = Math.min(b.y0, v3.y); b.y1 = Math.max(b.y1, v3.y); }
      CBZ.colliders.push(b);
    };
    const wide = (z) => (z < -5 ? 1.7 + (z + 8) * 0.27 : z < 0 ? 2.5 : z < 4 ? 2.7 - z * 0.1 : z < 7 ? 2.3 - (z - 4) * 0.37 : 1.2 - (z - 7) * 0.6);
    for (let z = -7.6; z < 8; z += 0.9) for (const s of [-1, 1]) {
      const x = s * wide(z), low = s > 0 && z > -5 && z < 3.2;
      setWreck(w); box(x - 0.14, x + 0.14, low ? 0 : 0.2, low ? 0.75 : z > 5 ? 2.7 : 1.8, z - 0.42, z + 0.42);
    }
    for (let z = -7.6; z < 8; z += 1.8) { setWreck(w); box(-0.7, 0.7, -0.2, 0.25, z - 0.9, z + 0.9); }
    setWreck(w); box(-1.2, 1.1, 1.5, 3.8, 0.4, 3.0);
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
  }
  function wreck(c) {
    const im = P.wreck; if (!wrecks) wrecks = wreckSpots();
    let best = null, bd = 260; for (const w of wrecks) { const d = hyp(w.x - c.x, w.z - c.z); if (d < bd) { bd = d; best = w; } }
    im.count = best ? 1 : 0; im.visible = !!best; if (!best) return;
    solid(best);
    im.setMatrixAt(0, setWreck(best)); im.setColorAt(0, col.setRGB(1, 1, 1)); im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
  }

  // ---- THE CLOCK ---------------------------------------------------------------
  let tick = 0, half = 0, near = 1e9;
  CBZ.onUpdate(47.05, function (dt) {
    if (!live() || !CBZ.player || !CBZ.player.pos) return;
    const p = CBZ.player.pos, high = p.y > 60;
    half += dt;
    if (half >= 0.5) {
      const d = half; half = 0;
      near = shore(p.x, p.z);
      smell(p.x, p.z, d);
      if (!high) call(d);
      if (F() && !queue && !high && near < 170 && (B.dry > 3 || B.v < 1)) stock(p.x, p.z);
    }
    if (queue) put(); else if ((tick++ & 7) === 0) sweep(!!F());
  });
  CBZ.onAlways(99.75, function (dt) {
    const c = CBZ.camera && CBZ.camera.position, ok = live() && !!c && c.y < 26 && near < REACH;
    if (!ok) { if (root && root.visible) { root.visible = false; him.on = false; for (const o of jel) o.rec.group.visible = false; } return; }
    if (!P) { if (!making) making = build(); making.next(); return; }
    if (root.parent !== CBZ.city.arena.root) { CBZ.city.arena.root.add(root); wrecks = null; }
    root.visible = true;
    if (!(CBZ.game.state === "playing")) return;
    const t = CBZ.waterClock ? CBZ.waterClock() : performance.now() / 1000;
    U.uSeaT.value = t;
    const lie = CBZ.cityShore ? CBZ.cityShore.version : 0;           // (the sand under it is laid as he comes)
    if (hyp(c.x - lastX, c.z - lastZ) > 3.5 || lie !== laid) { lastX = c.x; lastZ = c.z; laid = lie; dress(c.x, c.z); wreck(c); }
    drift(c, Math.min(0.1, dt || 0.016), t); scuttle(c, Math.min(0.1, dt || 0.016), t);
  });
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "sea-bottom", order: 60, ready: function () { return !!P; }, make: function () { return P ? [P.weed] : []; } });

  CBZ.seaLifeAudit = function () {
    const by = {}; for (const a of CBZ.cityWildlife || []) if (a.species && a.species.aquatic && !a.dead) by[a.species.id] = (by[a.species.id] || 0) + 1;
    const inst = {}; if (P) for (const k in P) inst[k] = P[k].count;
    return { blood: +B.v.toFixed(2), want: wanted(), dry: B.dry, by: by, n: Object.assign({}, N), near: near, bottom: inst, wrecks: wrecks, stings: stings };
  };
  CBZ.seaLifeShapes = SHAPES;
})();
