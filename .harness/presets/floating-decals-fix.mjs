/* FLOATING DECALS & SURFACE MARKS FIXES
   Before/after visual verification preset for Gang City.
   Covers:
     1. Car windscreen crack + blood splatter (exact A-pillar floating repro)
     2. Car bullet holes on curved windscreen & fender (plus r187 vMapUv atlas fix!)
     3. Fuel Tanker curved cylinder FLAMMABLE stripe & rear dome UN-1203 placard
     4. Punched exterior storefront window (white spiderweb vs dark concrete bruise) & wall cracks
     5. Gang turf graffiti tags flush on solid walls (vs 34 cm floating over windows)
     6. Armored truck curb-side livery clear of crew door + curved hydrant bullet holes
     7. Elevated rooftop ledge blood pools & oil puddles clipped cleanly at drop-off edges */

const subjects = [
  {
    id: "car-windshield-crack-blood",
    label: "Car Windshield Crack & Blood Splatter (A-Pillar Strike)",
    focus: "Purple sports coupe after glancing left A-pillar windscreen strike (exact repro of bug screenshot). BEFORE: flat 'screen-crack' quad floats in mid-air beside the A-pillar, and gore raycast projects streaked glass blood directly onto the floating quad. AFTER: both spiderweb crack and blood film project tightly onto the real curved windscreen triangles (<2 mm).",
    shot: "car-windshield-crack-blood",
  },
  {
    id: "car-bullet-holes",
    label: "Car Bullet Holes on Curved Windscreen & Fender",
    focus: "Oblique close-up of rifle hits on the curved windscreen A-pillar edge and front fender. BEFORE: flat PlaneGeometry quads hover off curved bodywork AND broken r128 vUv shader renders all 8 atlas tiles at once as a tiny 4x2 sticker sheet. AFTER: single-tile glass spiderwebs & paint dents projected flush onto real curved triangles (<2 mm).",
    shot: "car-bullet-holes",
  },
  {
    id: "fuel-tanker-placards",
    label: "Fuel Tanker — Curved Cylinder Stripe & Rear Dome Placard",
    focus: "Oblique rear-flank view of the stainless cylindrical Fuel Tanker on a downtown avenue. BEFORE: flat PlaneGeometry FLAMMABLE stripe and UN-1203 diamond placards float 90–165 mm proud of the curved barrel and elliptical rear dome. AFTER: cylindrical and dome-projected patches hug the tank flush (<6 mm).",
    shot: "fuel-tanker-placards",
  },
  {
    id: "window-and-wall-cracks",
    label: "Punched Storefront Glass & Concrete Wall Cracks",
    focus: "Exterior storefront view of a punched window pane and damaged masonry pier beside it. BEFORE: hoisted duplicate crackMat() paints an oversized black concrete bruise overhanging the glass frame at +5 cm, and normal-axis jitter floats concrete wall cracks up to 25 cm off the facade. AFTER: crisp white spiderweb clamped inside the pane and concrete cracks flush at 8 mm.",
    shot: "window-and-wall-cracks",
  },
  {
    id: "turf-tags-flush",
    label: "Gang Turf Graffiti Tag — Grazing Wall View",
    focus: "Unobstructed grazing view along a gang-claimed building facade. BEFORE: turf tag floats 34 cm (over a foot) off the wall face and straight across a recessed window opening. AFTER: raycasted onto solid masonry at 12 mm flush clearance.",
    shot: "turf-tags-flush",
  },
  {
    id: "armored-livery-hydrant",
    label: "Armored Truck Curb Livery & Curved Hydrant Bullet Holes",
    focus: "Curb-side view of the Securis armored truck beside a bullet-struck fire hydrant. BEFORE: SECURIS livery touches the crew door seam and unparented flat bullet holes jut off the curved hydrant barrel. AFTER: livery fits cleanly aft of the crew door and projected bullet holes wrap tightly around the curved hydrant cylinder.",
    shot: "armored-livery-hydrant",
  },
  {
    id: "ledge-blood-and-oil",
    label: "Elevated Rooftop Ledge — Blood Pools & Oil Puddles Clipped",
    focus: "Oblique edge view of an open rooftop drop-off after blood splatter and an oil spill 26 cm from the edge. BEFORE: flat unclipped blood pools and oil puddles overhang 1.5–2 m straight out into empty sky past the ledge. AFTER: blood shader-clips sharply to the exact ledge and oil/impact pools shrink cleanly inside the solid roof.",
    shot: "ledge-blood-and-oil",
  },
];

async function stageAll(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, missing: "CBZ/THREE" };
  const THREE = window.THREE;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__decalsOverlay") continue;
      child.style.visibility = "hidden";
    }
  };

  let S = window.__decalsSeq;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.30);
    for (let i = 0; i < 35; i++) CBZ.stepSim(1 / 30);
    await wait(200);

    const spawnX = CBZ.player && CBZ.player.pos ? CBZ.player.pos.x : 0;
    const spawnZ = CBZ.player && CBZ.player.pos ? CBZ.player.pos.z : 0;
    const overlay = document.createElement("div");
    overlay.id = "__decalsOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__decalsSeq = { overlay, temps: [], hiddenPeds: [], spawnX, spawnZ };
  }

  // Restore any temporarily hidden peds & clear temporary meshes
  for (const ped of S.hiddenPeds) if (ped && ped.group) ped.group.visible = true;
  S.hiddenPeds.length = 0;
  for (const obj of S.temps) if (obj && obj.parent) obj.parent.remove(obj);
  S.temps.length = 0;
  if (CBZ.player && CBZ.player.group) CBZ.player.group.visible = false;
  if (CBZ.player && CBZ.player.driving && CBZ.cityExitVehicle) {
    try { CBZ.cityExitVehicle(); } catch (_) {}
  }

  const subject = input.subject;
  const before = input.side === "before";
  let cx = S.spawnX, cy = 4, cz = S.spawnZ + 8, tx = S.spawnX, ty = 1, tz = S.spawnZ, fov = 42;
  const facts = [];

  const hideNearPeds = (x, z, r) => {
    for (const ped of (CBZ.cityPeds || [])) {
      if (ped && ped.group && ped.group.visible && ped.pos && Math.hypot(ped.pos.x - x, ped.pos.z - z) < r) {
        ped.group.visible = false;
        S.hiddenPeds.push(ped);
      }
    }
    CBZ.scene.traverse((o) => {
      if (o && o.visible && o.isInstancedMesh && /crowd|ped/i.test(o.name || "")) {
        o.visible = false;
        S.hiddenPeds.push({ group: o });
      }
    });
  };

  const findClearRoad = (offX, offZ) => {
    const A = CBZ.city && CBZ.city.arena;
    const bx = S.spawnX + (offX || 0), bz = S.spawnZ + (offZ || 0);
    if (A && A.groundDecalY) {
      for (let r = 0; r <= 72; r += 3) {
        for (let a = 0; a < 8; a++) {
          const x = bx + Math.cos(a * Math.PI / 4) * r;
          const z = bz + Math.sin(a * Math.PI / 4) * r;
          if (CBZ.cityWaterAt && CBZ.cityWaterAt(x, z)) continue;
          const gy = +A.groundDecalY(x, z);
          if (gy > 0.035 && gy < 0.072) {
            const near = CBZ.queryCollidersNear ? CBZ.queryCollidersNear(x, z, 6.5) : [];
            if (!near.length) return { x, z, y: gy };
          }
        }
      }
    }
    return { x: bx, z: bz, y: 0.05 };
  };

  const hasRealGlass = (c) => {
    let found = false;
    if (!c || !c.group) return false;
    c.group.traverse((o) => { if (o.isMesh && o.userData && o.userData.carGlass) found = true; });
    return found;
  };
  const stageCoupeAt = (x, y, z, paintHex) => {
    const cars = (CBZ.cityCars || []).filter((c) => {
      if (!c || c.dead || !c.group || c._isFuelTanker || c._airport) return false;
      const d = c.dims;
      if (!d || d.length < 3.8 || d.length > 5.3 || d.height > 1.7 || d.width < 1.65) return false;
      return true;
    });
    for (let i = 0; i < Math.min(8, cars.length); i++) {
      if (cars[i]._proxy && CBZ.cityWakeCar) CBZ.cityWakeCar(cars[i]);
    }
    const withGlass = cars.filter(hasRealGlass);
    const pool = withGlass.length ? withGlass : cars;
    pool.sort((a, b) => {
      const sc = (c) => {
        const k = String(c._bk || c.style || "").toLowerCase();
        if (/coupe|sport|super|gt|muscle/.test(k)) return 0;
        if (/sedan|compact/.test(k)) return 1;
        return 2;
      };
      return sc(a) - sc(b);
    });
    const car = pool[0];
    if (!car) return null;
    if (car._proxy && CBZ.cityWakeCar) CBZ.cityWakeCar(car);
    car.ai = false; car.v = 0; car.vx = 0; car.vz = 0; car.heading = 0;
    car.pos.set(x, y, z);
    car.group.position.set(x, y, z);
    car.group.rotation.set(0, 0, 0);
    car.group.visible = true;
    if (paintHex != null) {
      car.group.traverse((o) => {
        if (o.isMesh && o.material && !Array.isArray(o.material) && o.material._bodyPaint) {
          o.material = o.material.clone();
          o.material._bodyPaint = true;
          o.material.color.setHex(paintHex);
        }
      });
    }
    car.group.updateWorldMatrix(true, true);
    for (const oc of (CBZ.cityCars || [])) {
      if (!oc || oc === car || !oc.pos) continue;
      if (Math.hypot(oc.pos.x - x, oc.pos.z - z) < 16) {
        oc.pos.x += 34; if (oc.group) oc.group.position.x += 34;
      }
    }
    return car;
  };

  const primeCam = (x, y, z) => {
    if (CBZ.camera && CBZ.camera.position) CBZ.camera.position.set(x, y, z);
    if (CBZ.player && CBZ.player.pos) CBZ.player.pos.set(x, Math.max(0.1, y - 1.5), z);
  };

  if (subject.shot === "car-windshield-crack-blood") {
    const spot = findClearRoad(0, 0);
    const car = stageCoupeAt(spot.x, spot.y, spot.z, 0x9b3fd1);
    if (car && CBZ.carStrike) {
      if (CBZ.carStrike.clearCracks) CBZ.carStrike.clearCracks(car);
      if (CBZ.goreReset) try { CBZ.goreReset(); } catch (_) {}
      primeCam(car.pos.x + 2.3, car.pos.y + 2.1, car.pos.z - 3.6);
      hideNearPeds(car.pos.x, car.pos.z, 10);
      const CS = CBZ.carStrike;
      const Sshape = CS.shapeOf(car);
      // Windscreen (lab === 3) segment midpoint & outward normal using Sshape.py / Sshape.pz
      let sy = (Sshape.bonnetY + Sshape.top) * 0.52, sz = 0.45, sny = 0.7, snz = 0.7;
      for (let i = 0; i < Sshape.n; i++) {
        if (Sshape.lab[i] === 3) {
          const j = (i + 1) % Sshape.n;
          const dz = Sshape.pz[j] - Sshape.pz[i], dy = Sshape.py[j] - Sshape.py[i];
          const el = Math.hypot(dz, dy) || 1;
          sy = (Sshape.py[i] + Sshape.py[j]) * 0.5;
          sz = (Sshape.pz[i] + Sshape.pz[j]) * 0.5;
          // Outward normal of windscreen points +Z, +Y
          sny = Math.abs(dz) / el; snz = Math.abs(dy) / el;
          break;
        }
      }
      // Place head at lx = +0.76 * hw (well inside extruded lower-body hw so
      // CORE.query classifies it as LAB.SCREEN=3 rather than LAB.SIDE, yet STILL
      // 18–25 cm OUTSIDE the tapered sports-coupe windscreen A-pillar!), grazing
      // the windscreen plane at 17 m/s — exact repro of the user's screenshot!
      const RAD = new Float32Array(13).fill(0.14);
      const p = new Float32Array(39), q = new Float32Array(39), kv = new Float32Array(39);
      const lx = Sshape.hw * 0.76;
      car.v = 17; car.vz = 17; car.vx = 0;
      const beforeCracks = CS.audit.cracks || 0;
      for (const offset of [0.06, 0.02, -0.02, -0.06]) {
        const wx = car.pos.x + lx;
        const wy = car.pos.y + sy + sny * offset;
        const wz = car.pos.z + sz + snz * offset;
        for (let i = 0; i < 13; i++) {
          p[i * 3] = wx; p[i * 3 + 1] = wy - (i > 0 ? 0.55 : 0); p[i * 3 + 2] = wz + 3.0;
          q[i * 3] = wx; q[i * 3 + 1] = wy - (i > 0 ? 0.55 : 0); q[i * 3 + 2] = wz + 3.0;
        }
        const fakeSlot = { p, q, kv, k: 1, asleep: false, still: 0, wallT: 0, actor: { pos: new THREE.Vector3(wx, wy, wz) } };
        CS.engage(fakeSlot, car, { d: 0.06, side: 1, v: 17 }, RAD, false);
        p[0] = wx; p[1] = wy; p[2] = wz;
        q[0] = wx; q[1] = wy; q[2] = wz;
        CS.post(fakeSlot, 1 / 60, RAD);
        if ((CS.audit.cracks || 0) > beforeCracks) break;
      }
      car.v = 0; car.vz = 0;
      // Also stamp a rear-left bumper blood hit matching the user's screenshot
      if (CBZ.goreCarStrike) {
        CBZ.goreCarStrike(car, car.pos.x + Sshape.hw * 0.65, car.pos.y + 0.50, car.pos.z + Sshape.zr - 0.05, 0, 0, 1, 0.75);
      }
      for (let f = 0; f < 6; f++) CBZ.stepSim(1 / 60);

      let crackCount = 0, crackVerts = 0, crackFloatMm = 0;
      const glassBoxes = [];
      car.group.updateWorldMatrix(true, true);
      car.group.traverse((o) => {
        if (o.isMesh && o.name !== "screen-crack" && o.userData && o.userData.carGlass) {
          glassBoxes.push(new THREE.Box3().setFromObject(o));
        }
      });
      car.group.traverse((o) => {
        if (o.isMesh && o.name === "screen-crack" && o.visible && o.geometry && o.geometry.attributes && o.geometry.attributes.position) {
          crackCount++;
          const pa = o.geometry.attributes.position;
          crackVerts += pa.count;
          const v = new THREE.Vector3();
          for (let i = 0; i < pa.count; i++) {
            v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld);
            let bd = 1e9;
            for (const gb of glassBoxes) {
              const cp = gb.clampPoint(v, new THREE.Vector3());
              const d = v.distanceTo(cp);
              if (d < bd) bd = d;
            }
            if (bd < 1e8 && bd * 1000 > crackFloatMm) crackFloatMm = bd * 1000;
          }
        }
      });
      facts.push(`cracks ${crackCount}`, `crackVerts ${crackVerts}`, `crackFloat ${crackFloatMm.toFixed(0)}mm`);
      if (CBZ.goreVehicleAudit) {
        const ga = CBZ.goreVehicleAudit();
        facts.push(`bloodPcs ${ga.pieces || 0}`, `bloodFloat ${(ga.floatMm || 0).toFixed(1)}mm`);
      }

      // Tight rear-left 3/4 view matching user's exact screenshot perspective looking past left A-pillar & mirror
      cx = car.pos.x + 1.75; cy = car.pos.y + 1.62; cz = car.pos.z - 2.25;
      tx = car.pos.x + 0.42; ty = car.pos.y + 0.98; tz = car.pos.z + 0.55;
      fov = 34;
    }
  } else if (subject.shot === "car-bullet-holes") {
    const spot = findClearRoad(18, 0);
    const car = stageCoupeAt(spot.x, spot.y, spot.z, 0x2c6fb8);
    if (car && CBZ.bulletHole) {
      if (CBZ.bulletHolesReset) CBZ.bulletHolesReset();
      if (CBZ.carStrike && CBZ.carStrike.clearCracks) CBZ.carStrike.clearCracks(car);
      if (CBZ.goreReset) try { CBZ.goreReset(); } catch (_) {}
      const d = car.dims || { width: 2.0, length: 4.5, height: 1.4 };
      const hw = d.width * 0.5;
      primeCam(car.pos.x + 2.4, car.pos.y + 1.5, car.pos.z + 2.7);
      hideNearPeds(car.pos.x, car.pos.z, 10);
      const shots = [
        { p: { x: car.pos.x + 0.54, y: car.pos.y + 1.15, z: car.pos.z + 0.62 }, n: { x: 0.25, y: 0.55, z: 0.80 }, dir: { x: -0.15, y: -0.35, z: -0.92 }, mm: 12.7 },
        { p: { x: car.pos.x + 0.25, y: car.pos.y + 1.10, z: car.pos.z + 0.72 }, n: { x: 0.05, y: 0.55, z: 0.83 }, dir: { x: 0, y: -0.35, z: -0.93 }, mm: 12.7 },
        { p: { x: car.pos.x + 0.60, y: car.pos.y + 1.22, z: car.pos.z + 0.46 }, n: { x: 0.45, y: 0.45, z: 0.77 }, dir: { x: -0.35, y: -0.25, z: -0.90 }, mm: 12.7 },
        { p: { x: car.pos.x + hw, y: car.pos.y + 0.72, z: car.pos.z + 1.35 }, n: { x: 0.9, y: 0.2, z: 0.35 }, dir: { x: -0.95, y: -0.1, z: -0.25 }, mm: 14 },
        { p: { x: car.pos.x + hw, y: car.pos.y + 0.78, z: car.pos.z + 0.55 }, n: { x: 1, y: 0.1, z: 0 }, dir: { x: -1, y: -0.05, z: 0 }, mm: 14 },
        { p: { x: car.pos.x + hw * 0.84, y: car.pos.y + 0.82, z: car.pos.z + 1.65 }, n: { x: 0.55, y: 0.6, z: 0.55 }, dir: { x: -0.45, y: -0.5, z: -0.74 }, mm: 14 },
      ];
      let stamped = 0;
      for (const sh of shots) {
        const res = CBZ.bulletHole(sh.p, sh.n, { mm: sh.mm, parent: car.group, car: true, noProp: true, dist: 4, dir: sh.dir });
        if (res) stamped++;
      }
      let holeMeshes = 0, holeVerts = 0;
      car.group.traverse((o) => {
        if (o.isMesh && o._bulletHole && o.visible && o.geometry && o.geometry.attributes && o.geometry.attributes.position) {
          holeMeshes++; holeVerts += o.geometry.attributes.position.count;
        }
      });
      facts.push(`stamped ${stamped}`, `holeMeshes ${holeMeshes}`, `verts ${holeVerts}`);
      cx = car.pos.x + 2.35; cy = car.pos.y + 1.50; cz = car.pos.z + 2.65;
      tx = car.pos.x + 0.38; ty = car.pos.y + 1.00; tz = car.pos.z + 0.78;
      fov = 34;
    }
  } else if (subject.shot === "fuel-tanker-placards") {
    const spot = findClearRoad(-18, 0);
    if (CBZ.carStyleBuilders && CBZ.carStyleBuilders.tanker) {
      const grp = CBZ.carStyleBuilders.tanker();
      grp.position.set(spot.x, spot.y, spot.z);
      grp.rotation.set(0, 0, 0);
      CBZ.scene.add(grp);
      S.temps.push(grp);
      grp.updateWorldMatrix(true, true);
      hideNearPeds(spot.x, spot.z, 10);
      for (const oc of (CBZ.cityCars || [])) {
        if (oc && oc.pos && Math.hypot(oc.pos.x - spot.x, oc.pos.z - spot.z) < 16) {
          oc.pos.x += 34; if (oc.group) oc.group.position.x += 34;
        }
      }
      let maxFloatMm = 0;
      const tankY = 2.16, tankR = 1.08;
      grp.traverse((o) => {
        if (!o.isMesh || !o.material || !o.material.polygonOffset) return;
        const pa = o.geometry && o.geometry.attributes && o.geometry.attributes.position;
        if (!pa) return;
        const v = new THREE.Vector3();
        for (let i = 0; i < pa.count; i++) {
          v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld);
          const lx = v.x - spot.x, ly = v.y - spot.y - tankY, lz = v.z - spot.z;
          let err = 0;
          if (lz > -4.34) err = Math.abs(Math.hypot(lx, ly) - tankR);
          else { const dz = (lz - (-4.345)) / 0.42; err = Math.abs(Math.hypot(lx, ly, dz) - tankR) * 0.42; }
          if (err * 1000 > maxFloatMm) maxFloatMm = err * 1000;
        }
      });
      facts.push(`maxTankDecalFloat ${maxFloatMm.toFixed(0)}mm`);
      cx = spot.x + 2.55; cy = spot.y + 2.50; cz = spot.z - 6.65;
      tx = spot.x + 0.55; ty = spot.y + 2.08; tz = spot.z - 2.55;
      fov = 38;
    }
  } else if (subject.shot === "window-and-wall-cracks") {
    // Pick a non-collider building window pane (ground or 2nd floor) visible from outside,
    // punch-crack it (force=false), and crack the adjacent masonry wall beside it!
    const allPanes = (CBZ.cityGlassRecs || []).filter((p) => p && !p.shattered && !p.cracked && !p.col && p.y >= 1.0 && p.y <= 9.5 && Math.max(p.hw, p.hd) >= 0.4 && Math.max(p.hw, p.hd) <= 1.5);
    allPanes.sort((a, b) => (a.y - b.y) * 8 + (Math.hypot(a.x - S.spawnX, a.z - S.spawnZ) - Math.hypot(b.x - S.spawnX, b.z - S.spawnZ)));
    let gp = null, onx = 0, onz = 1;
    for (let i = 0; i < Math.min(120, allPanes.length) && !gp; i++) {
      const p = allPanes[i];
      const horiz = p.hd <= p.hw;
      const dirs = horiz ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]];
      for (const [nx, nz] of dirs) {
        if (CBZ.losRaycast && CBZ.losBlockers && CBZ.losBlockers.length) {
          const rc = new THREE.Raycaster(new THREE.Vector3(p.x + nx * 2.5, p.y, p.z + nz * 2.5), new THREE.Vector3(-nx, 0, -nz), 0, 2.25);
          const hits = CBZ.losRaycast(rc, CBZ.losBlockers);
          if (hits && hits.some((h) => h && h.object && h.object.material && !h.object.material.transparent)) continue;
        }
        const txU = -nz, tzU = nx, span = Math.max(p.hw, p.hd);
        const hx = p.x + txU * (span * 0.58), hy = p.y + p.hh * 0.25, hz = p.z + tzU * (span * 0.58);
        primeCam(p.x + nx * 2.8, p.y + 0.1, p.z + nz * 2.8);
        if (CBZ.cityShatterRay) CBZ.cityShatterRay(hx + nx * 1.1, hy, hz + nz * 1.1, -nx, 0, -nz, 2.6, false);
        if (p.cracked) { gp = p; onx = nx; onz = nz; break; }
      }
    }
    if (gp) {
      const nx = onx, nz = onz, txU = -nz, tzU = nx;
      const span = Math.max(gp.hw, gp.hd);
      hideNearPeds(gp.x, gp.z, 10);
      if (CBZ.cityWoundWall) {
        const wx = gp.x + txU * (span + 0.72), wz = gp.z + tzU * (span + 0.72);
        CBZ.cityWoundWall(wx + nx * 0.06, gp.y, wz + nz * 0.06, 1.7, nx, nz);
        CBZ.cityWoundWall(wx + nx * 0.06, gp.y, wz + nz * 0.06, 0.7, nx, nz);
      }
      facts.push(`pane ${(span * 2).toFixed(2)}x${(gp.hh * 2).toFixed(2)}m`, `cracked ${!!gp.cracked}`);
      cx = gp.x + nx * 2.25 + txU * 1.45;
      cy = gp.y + 0.12;
      cz = gp.z + nz * 2.25 + tzU * 1.45;
      tx = gp.x + txU * 0.25;
      ty = gp.y;
      tz = gp.z + tzU * 0.25;
      fov = 42;
    }
  } else if (subject.shot === "turf-tags-flush") {
    const A = CBZ.city && CBZ.city.arena;
    const allLots = A ? ((A.annex && A.annex.lots) ? (A.lots || []).concat(A.annex.lots) : (A.lots || [])) : [];
    const gangLots = allLots.filter((l) => l && l.building && l.building.gang && !l.demolished && !l.building.deferred && l.building.door && l.building.facade !== "glass");
    gangLots.sort((a, b) => Math.hypot(a.cx - S.spawnX, a.cz - S.spawnZ) - Math.hypot(b.cx - S.spawnX, b.cz - S.spawnZ));
    let pickedTag = null, pickedFront = null;
    for (let li = 0; li < gangLots.length; li++) {
      const lot = gangLots[li];
      const f = CBZ.cityLotFront ? CBZ.cityLotFront(lot) : null;
      if (!f) continue;
      CBZ.player.pos.set(f.mx + f.ox * 5, 0.1, f.mz + f.oz * 5);
      if (CBZ.cityTurfTagsDirty) CBZ.cityTurfTagsDirty();
      for (let k = 0; k < 4; k++) CBZ.stepSim(1 / 30);
      const tags = CBZ.cityTurfTags ? CBZ.cityTurfTags() : [];
      const match = tags.find((tg) => Math.hypot(tg.x - f.mx, tg.z - f.mz) < f.half + 3);
      if (match) { pickedTag = match; pickedFront = f; break; }
    }
    if (pickedTag && pickedFront) {
      const f = pickedFront;
      hideNearPeds(pickedTag.x, pickedTag.z, 14);
      let gapMm = -1;
      if (CBZ.losRaycast && CBZ.losBlockers && CBZ.losBlockers.length) {
        const rc = new THREE.Raycaster(
          new THREE.Vector3(pickedTag.x + f.ox * 0.5, pickedTag.y, pickedTag.z + f.oz * 0.5),
          new THREE.Vector3(-f.ox, 0, -f.oz), 0, 2.0
        );
        const hits = CBZ.losRaycast(rc, CBZ.losBlockers);
        let best = null;
        if (hits) for (const h of hits) if (!best || h.distance < best.distance) best = h;
        if (best) gapMm = (best.distance - 0.5) * 1000;
      }
      facts.push(`gang ${pickedTag.gang}`, `wallGap ${gapMm >= 0 ? gapMm.toFixed(0) + "mm" : "over-window"}`);
      let side = 1;
      if (CBZ.losRaycast && CBZ.losBlockers && CBZ.losBlockers.length) {
        for (const sgn of [1, -1]) {
          const ox0 = pickedTag.x + f.ox * 2.55 + f.tx * (2.15 * sgn);
          const oz0 = pickedTag.z + f.oz * 2.55 + f.tz * (2.15 * sgn);
          const d = new THREE.Vector3(pickedTag.x - ox0, 0, pickedTag.z - oz0);
          const dist = d.length();
          const hits = CBZ.losRaycast(new THREE.Raycaster(new THREE.Vector3(ox0, pickedTag.y + 0.1, oz0), d.normalize(), 0, dist - 0.25), CBZ.losBlockers);
          if (!hits || !hits.length) { side = sgn; break; }
        }
      }
      cx = pickedTag.x + f.ox * 2.55 + f.tx * (2.15 * side);
      cy = pickedTag.y + 0.15;
      cz = pickedTag.z + f.oz * 2.55 + f.tz * (2.15 * side);
      tx = pickedTag.x - f.ox * 0.05;
      ty = pickedTag.y - 0.05;
      tz = pickedTag.z - f.oz * 0.05;
      fov = 40;
    }
  } else if (subject.shot === "armored-livery-hydrant") {
    if (CBZ.bulletHolesReset) CBZ.bulletHolesReset();
    const props = (CBZ.cityStreetShootables ? CBZ.cityStreetShootables() : []).filter((s) => s && !s.smashed && (s.type === "hydrant" || s.type === "mailbox" || s.type === "meter"));
    props.sort((a, b) => {
      const pr = (s) => s.type === "hydrant" ? 0 : 1;
      if (pr(a) !== pr(b)) return pr(a) - pr(b);
      return Math.hypot(a.x - S.spawnX, a.z - S.spawnZ) - Math.hypot(b.x - S.spawnX, b.z - S.spawnZ);
    });
    const hyd = props[0];
    const spot = hyd ? { x: hyd.x, y: (CBZ.floorAt ? CBZ.floorAt(hyd.x, hyd.z) : 0.08), z: hyd.z } : findClearRoad(0, 20);
    hideNearPeds(spot.x, spot.z, 14);
    if (CBZ.carStyleBuilders && CBZ.carStyleBuilders.armored) {
      const grp = CBZ.carStyleBuilders.armored();
      grp.position.set(spot.x + 2.55, spot.y, spot.z + 1.05);
      grp.rotation.set(0, 0, 0);
      CBZ.scene.add(grp);
      S.temps.push(grp);
      for (const oc of (CBZ.cityCars || [])) {
        if (oc && oc.pos && Math.hypot(oc.pos.x - spot.x, oc.pos.z - spot.z) < 14) {
          oc.pos.x += 30; if (oc.group) oc.group.position.x += 30;
        }
      }
      primeCam(spot.x - 2.35, spot.y + 1.35, spot.z - 2.55);
      let shotOk = 0;
      if (hyd && CBZ.cityShootProp) {
        const hy = hyd.y != null ? hyd.y : (spot.y + 0.45);
        if (CBZ.cityShootProp({ x: hyd.x - 1.4, y: hy, z: hyd.z - 1.2 }, { x: hyd.x + 1.4, y: hy, z: hyd.z + 1.2 })) shotOk++;
        if (CBZ.cityShootProp({ x: hyd.x - 1.2, y: hy - 0.10, z: hyd.z - 1.4 }, { x: hyd.x + 1.2, y: hy - 0.10, z: hyd.z + 1.4 })) shotOk++;
        if (hyd.gy) hyd.gy.t = 0;
      }
      const ha = CBZ.bulletHoleAudit ? CBZ.bulletHoleAudit() : {};
      facts.push(`prop ${hyd ? hyd.type : "none"}`, `hits ${shotOk}`, `mounted ${ha.mounted || 0}`, `world ${ha.world || 0}`);
      cx = spot.x - 2.55; cy = spot.y + 1.45; cz = spot.z - 2.65;
      tx = spot.x + 0.75; ty = spot.y + 1.35; tz = spot.z - 0.10;
      fov = 44;
    }
  } else if (subject.shot === "ledge-blood-and-oil") {
    // Low elevated terrace/walkway edge (3.0–5.0 m, no tall parapet wall) where BEFORE
    // overhangs blood & rainbow oil straight through the edge into open air!
    const allPlats = CBZ.platforms || [];
    const plats = allPlats.filter((p) => p && p.top >= 2.8 && p.top <= 4.8 && (p.maxX - p.minX) >= 6 && (p.maxZ - p.minZ) >= 6);
    plats.sort((a, b) => Math.hypot((a.minX + a.maxX) * 0.5 - S.spawnX, (a.minZ + a.maxZ) * 0.5 - S.spawnZ) - Math.hypot((b.minX + b.maxX) * 0.5 - S.spawnX, (b.minZ + b.maxZ) * 0.5 - S.spawnZ));
    const plat = plats[0];
    if (plat) {
      const lx = plat.maxX - 0.26;
      const lz = (plat.minZ + plat.maxZ) * 0.5;
      const ly = plat.top;
      primeCam(plat.maxX + 3.4, ly + 1.5, lz - 3.8);
      hideNearPeds(lx, lz, 10);
      if (CBZ.goreReset) try { CBZ.goreReset(); } catch (_) {}
      if (CBZ.fuelHazards && CBZ.fuelHazards.clearFx) CBZ.fuelHazards.clearFx();
      if (CBZ.gore) {
        CBZ.gore({ x: lx, y: ly + 0.15, z: lz - 1.2 }, { blood: 2.0, pool: true, count: 16 });
        CBZ.gore({ x: lx, y: ly + 0.15, z: lz - 0.1 }, { blood: 2.0, pool: true, count: 16 });
      }
      if (CBZ.cityImpactSplat) CBZ.cityImpactSplat(lx, ly + 0.15, lz + 0.8, { speed: 24 });
      if (CBZ.fuelHazards && CBZ.fuelHazards.spawnOilPuddle) {
        CBZ.fuelHazards.spawnOilPuddle(lx - 0.05, lz + 2.2, { radius: 2.2, startR: 2.2, y: ly });
      }
      for (let f = 0; f < 18; f++) CBZ.stepSim(1 / 30);
      const oilR = CBZ.fuelHazards && CBZ.fuelHazards.puddles && CBZ.fuelHazards.puddles[0] ? CBZ.fuelHazards.puddles[0].targetR : 0;
      facts.push(`ledgeTop ${ly.toFixed(1)}m`, `edgeDist 0.26m`, `oilR ${oilR.toFixed(2)}m`);
      cx = plat.maxX + 3.4; cy = ly + 1.45; cz = lz - 3.8;
      tx = plat.maxX - 0.15; ty = ly - 0.10; tz = lz + 0.55;
      fov = 42;
    }
  }

  const aspect = (CBZ.renderer.domElement.width || 1180) / Math.max(1, CBZ.renderer.domElement.height || 700);
  const camera = new THREE.PerspectiveCamera(fov, aspect, 0.15, 2400);
  camera.position.set(cx, cy, cz);
  camera.lookAt(tx, ty, tz);
  camera.updateMatrixWorld();

  if (typeof CBZ.skySync === "function") CBZ.skySync();
  hideHud();
  if (CBZ.renderer.info && CBZ.renderer.info.reset) CBZ.renderer.info.reset();
  CBZ.renderer.render(CBZ.scene, camera);
  const render = (CBZ.renderer.info && CBZ.renderer.info.render) || {};

  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:20px;left:24px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:56px;left:24px;font-size:22px;font-weight:800;letter-spacing:-.02em;max-width:720px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:88px;left:26px;color:#d0dde7;font-size:12px;font-weight:550;max-width:680px;line-height:1.42";
  q("facts").textContent = facts.concat([`drawCalls ${render.calls || 0}`]).join(" · ");
  q("facts").style.cssText = "position:absolute;right:24px;top:22px;font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:#9fe8c3;text-align:right;max-width:460px";

  return { ok: true, cam: [cx, cy, cz].map((v) => +v.toFixed(1)), facts, metrics: { drawCalls: Number(render.calls || 0) } };
}

export default {
  id: "floating-decals-fix",
  title: "Gang City: Floating Decals & Surface Marks Fix",
  description: "Eliminates floating broken-glass cracks and blood marks on cars (projected onto real curved glass via CBZ.surfaceDecal), projects mounted car & prop bullet holes onto real mesh triangles (and fixes r187 vMapUv atlas selection so bullet holes stop rendering all 8 tiles at once), clips world bullet holes & ground blood/oil/scorch pools at walls/windows/ledges, curves Fuel Tanker FLAMMABLE stripes & UN-1203 placards onto the stainless barrel & rear dome, fixes duplicate crackMat() & wall-crack normal jitter in buildings.js, seats gang turf tags flush on solid walls, clears armored truck curb livery off the crew door, and grounds skidmarks, blob shadows, and torso blood soaks.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: { drawCalls: { label: "Draw calls", better: "lower" } },
  subjects,
  stage: stageAll,
};
