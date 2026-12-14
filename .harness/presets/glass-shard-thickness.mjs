/* GLASS SHARD THICKNESS & SCALE REALISM — before/after visual verification preset
   Directly compares BEFORE (origin/main — huge 30-55 cm, 4-14 cm thick ice-brick shards)
   vs AFTER (true 4.5-6.5 mm thin glass, realistic shard diameters, pane-wide safety-glass
   dice & fine splinter cascades) across all window types:
     1. car-windshield-blowout   — Laminated windshield blowout mid-air (115 ms)
     2. car-side-window-shatter  — Tempered car door window 1-shot shatter (115 ms)
     3. car-windshield-aftermath — Settled glass on hood/street + thin crystal frame remnants (1.4 s)
     4. bus-shelter-tempered     — Street bus shelter tempered panel mid-shatter (130 ms)
     5. storefront-plate-glass   — Downtown storefront plate window mid-shatter (130 ms)
     6. storefront-settled-glass — Sidewalk glass carpet below shattered storefront (1.4 s)

   HARNESS TRAP: stage() is serialized by toString(); keep all helpers inside. */

const subjects = [
  {
    id: "car-windshield-blowout",
    shot: "car-windshield-blowout",
    label: "01 · Car Windshield Blowout (115 ms) — 5.5 mm Thin Laminated Shards & Spray",
    focus: "115 ms after blowing out a sedan windshield. BEFORE: huge 30-40 cm, 10 cm thick milky ice blocks (curvature depth leaked into shard thickness!). AFTER: razor-thin 5.5 mm laminated chunks (7-15 cm) + dense sparkling pane-wide glass fragments.",
  },
  {
    id: "car-windshield-aftermath",
    shot: "car-windshield-aftermath",
    label: "02 · Car Glass Aftermath (1.4 s) — Thin Frame Remnants & Street Glass",
    focus: "1.4 s after car windshield blowout looking across A-pillar remnants and street. BEFORE: chunky thick slabs scattered beside the car. AFTER: delicate 4.5 mm crystal remnants in the frame and thin sparkling glass carpet flush on the asphalt.",
  },
  {
    id: "car-side-window-shatter",
    shot: "car-side-window-shatter",
    label: "03 · Car Side Window (115 ms) — 4.5 mm Tempered Safety-Glass Cascade",
    focus: "115 ms after 1 single 9mm shot hits an SUV driver door window. BEFORE: huge 25 cm, 8 cm thick chunks + grit pinched to one line. AFTER: true 4.5 mm thin fragile clusters + 100+ tiny 1-3 cm tempered safety-glass pebbles blanketing the whole window opening.",
  },
  {
    id: "bus-shelter-tempered",
    shot: "bus-shelter-tempered",
    label: "04 · Street Bus Shelter (130 ms) — 5 mm Tempered Pebble & Flake Curtain",
    focus: "130 ms after shooting a street bus shelter panel. BEFORE: giant 40-55 cm, 4 cm thick blocks. AFTER: realistic 5 mm tempered small clusters + dense pane-wide safety-glass pebble & sharp flake waterfall.",
  },
  {
    id: "storefront-plate-glass",
    shot: "storefront-plate-glass",
    label: "05 · Building Storefront Window (130 ms) — 6.5 mm Thin Plate Shards",
    focus: "130 ms after shooting a downtown ground-floor storefront pane. BEFORE: thick 4-10 cm oversized slabs. AFTER: razor-thin 6.5 mm sharp jagged glass shards (8-22 cm) + dense pane-wide acute splinters and diamond glints.",
  },
  {
    id: "storefront-settled-glass",
    shot: "storefront-settled-glass",
    label: "06 · Storefront Sidewalk Aftermath (1.4 s) — Thin Settled Glass Carpet",
    focus: "Low angle 1.4 s after storefront shatter. BEFORE: thick oversized slabs resting on the pavement. AFTER: natural shimmering carpet of razor-thin clear glass fragments and fine crystal splinters flush on the concrete.",
  },
];

async function stageGlassShardThickness(input) {
  const CBZ = window.CBZ;
  const T = window.THREE;
  if (!CBZ || !T) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const deadline = Date.now() + budgetMs;
    while (Date.now() < deadline) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.tagName === "SCRIPT" || child.tagName === "STYLE") continue;
      if (child.id === "__gstOverlay") continue;
      child.style.visibility = "hidden";
    }
  };
  const hidePlayer = () => {
    try { if (CBZ.fpsSetActive) CBZ.fpsSetActive(false); } catch (_) {}
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
    if (CBZ.player && CBZ.player.group) CBZ.player.group.visible = false;
  };
  const tick = (n, dt) => {
    const h = dt || (1 / 60);
    for (let i = 0; i < n; i++) {
      if (CBZ.game && CBZ.game.state === "paused") {
        try { CBZ.game.state = "playing"; } catch (_) {}
      }
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      try { CBZ.stepSim(h); } catch (_) {}
      if (CBZ.player) { CBZ.player.dead = false; CBZ.player.hp = 100; }
    }
  };

  // Measure real live rigid-body glass shard max thickness & max diameter!
  const measureGlassShards = () => {
    let count = 0, maxThickMm = 0, sumThickMm = 0, maxSpanCm = 0, sumSpanCm = 0;
    if (CBZ.debris && CBZ.debris.forEachLive) {
      CBZ.debris.forEachLive((b) => {
        if (!b || b.kind !== "glass" || !b.ext) return;
        const g = b.mesh && b.mesh.geometry;
        let thick = Math.min(b.ext[0], b.ext[1], b.ext[2]) * 2;
        let span = Math.max(b.ext[0], b.ext[1], b.ext[2]) * 2;
        // True oriented thickness from the piece's own vertices along its normal
        if (g && g.attributes && g.attributes.position && g.attributes.normal) {
          const pos = g.attributes.position, nrm = g.attributes.normal;
          // Use the face normal of the largest triangle to measure true slab thickness
          let bestA = -1, nx = 0, ny = 1, nz = 0;
          for (let i = 0; i + 2 < pos.count; i += 3) {
            const ax = pos.getX(i + 1) - pos.getX(i), ay = pos.getY(i + 1) - pos.getY(i), az = pos.getZ(i + 1) - pos.getZ(i);
            const bx = pos.getX(i + 2) - pos.getX(i), by = pos.getY(i + 2) - pos.getY(i), bz = pos.getZ(i + 2) - pos.getZ(i);
            const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
            const a2 = cx * cx + cy * cy + cz * cz;
            if (a2 > bestA) { bestA = a2; nx = cx; ny = cy; nz = cz; }
          }
          const nl = Math.hypot(nx, ny, nz) || 1;
          nx /= nl; ny /= nl; nz /= nl;
          let w0 = Infinity, w1 = -Infinity, rMax = 0;
          for (let i = 0; i < pos.count; i++) {
            const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
            const w = px * nx + py * ny + pz * nz;
            if (w < w0) w0 = w; if (w > w1) w1 = w;
            const r = Math.hypot(px, py, pz);
            if (r > rMax) rMax = r;
          }
          if (isFinite(w1 - w0)) thick = w1 - w0;
          if (rMax > 0) span = rMax * 2;
        }
        const tMm = thick * 1000, sCm = span * 100;
        count++;
        sumThickMm += tMm; if (tMm > maxThickMm) maxThickMm = tMm;
        sumSpanCm += sCm; if (sCm > maxSpanCm) maxSpanCm = sCm;
      });
    }
    const st = CBZ.debris && CBZ.debris.stats ? CBZ.debris.stats() : null;
    return {
      liveGlass: count,
      gritLive: st ? (st.grit || 0) : 0,
      avgThickMm: count ? +(sumThickMm / count).toFixed(1) : 0,
      maxThickMm: +maxThickMm.toFixed(1),
      avgSpanCm: count ? +(sumSpanCm / count).toFixed(1) : 0,
      maxSpanCm: +maxSpanCm.toFixed(1),
    };
  };

  let S = window.__gstSeq;
  if (!S) {
    const booted = await until(
      () => CBZ.game && (CBZ.bootComplete || CBZ.game.state === "title") &&
        CBZ.stepSim && document.getElementById("playBtn") && document.querySelector('[data-mode="city"]'),
      360000
    );
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) { CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false; CBZ.CONFIG.GANG_PERSIST = false; }
    document.querySelector('[data-mode="city"]').click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      if (CBZ.game.state === "paused" && CBZ.city && CBZ.city.arena) { CBZ.game.state = "playing"; return true; }
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 600000, 300);
    if (!playing) return { ok: false, err: "never reached city playing" };
    await until(() => {
      const c = document.getElementById("bootload");
      return !c || getComputedStyle(c).display === "none";
    }, 30000, 50);
    if (CBZ.game.cityCampaign) CBZ.game.cityCampaign.phase = "endless_contracts";
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    try { if (CBZ.dayPhase) CBZ.dayPhase(0.28); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(350);
    tick(60);

    const cam = new T.PerspectiveCamera(38, (input.width || 1280) / (input.height || 760), 0.05, 1800);
    const overlay = document.createElement("div");
    overlay.id = "__gstOverlay";
    overlay.style.cssText =
      "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;" +
      "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);

    const A = CBZ.city && CBZ.city.arena;
    let sx = 0, sz = 0, heading = 0, vertical = true;
    if (A && A.roads && A.roads.length) {
      const r = A.roads[0];
      sx = r.x; sz = r.z; vertical = !!r.vertical;
      heading = vertical ? 0 : Math.PI / 2;
    }
    const sy = (CBZ.floorAt && CBZ.floorAt(sx, sz)) || 0;

    // Pick a clean sunlit ground-floor storefront plate window with clear sidewalk in front
    const colsNear = (x, z, r) => (CBZ.queryCollidersNear ? CBZ.queryCollidersNear(x, z, r, []) : []);
    const blockedAt = (x, y, z) => {
      for (const c of colsNear(x, z, 0.7)) {
        if (!c || c.minX == null) continue;
        if (x >= c.minX - 0.15 && x <= c.maxX + 0.15 && z >= c.minZ - 0.15 && z <= c.maxZ + 0.15) {
          const y0 = c.y0 != null ? c.y0 : -1e9, y1 = c.y1 != null ? c.y1 : 1e9;
          if (y >= y0 && y <= y1) return true;
        }
      }
      return false;
    };
    let storefront = null, sfBest = 1e9;
    for (const gp of (CBZ.cityGlassRecs || [])) {
      if (!gp || gp.shattered || gp.mesh || !gp.pool || gp.yaw) continue;
      if (gp.glassStyle === "tempered") continue;
      const horiz = gp.hd <= gp.hw;
      const pw = Math.max(gp.hw, gp.hd) * 2, ph = gp.hh * 2;
      if (pw < 1.2 || pw > 3.0 || ph < 1.3 || ph > 3.2 || gp.y < 1.1 || gp.y > 2.6) continue;
      let nx = 0, nz = 0;
      if (gp.win && gp.win.out) { nx = horiz ? 0 : gp.win.out; nz = horiz ? gp.win.out : 0; }
      else {
        const pOk = !blockedAt(gp.x + (horiz ? 0 : 2.8), gp.y, gp.z + (horiz ? 2.8 : 0));
        const nOk = !blockedAt(gp.x - (horiz ? 0 : 2.8), gp.y, gp.z - (horiz ? 2.8 : 0));
        if (pOk === nOk) continue;
        nx = horiz ? 0 : (pOk ? 1 : -1); nz = horiz ? (pOk ? 1 : -1) : 0;
      }
      if (blockedAt(gp.x + nx * 1.5, gp.y, gp.z + nz * 1.5) || blockedAt(gp.x + nx * 3.5, gp.y, gp.z + nz * 3.5)) continue;
      const sc = Math.hypot(gp.x, gp.z) + (nz > 0 || nx > 0 ? 0 : 70);
      if (sc < sfBest) { sfBest = sc; storefront = { gp, horiz, nx, nz }; }
    }

    S = window.__gstSeq = { cam, overlay, sx, sy, sz, heading, vertical, sedan: null, sideCar: null, storefront };
    window.__cbzVisualCompare = {
      render() {
        try {
          const r = CBZ.renderer;
          r.setSize(r.domElement.clientWidth || r.domElement.width, r.domElement.clientHeight || r.domElement.height, false);
          S.cam.aspect = r.domElement.width / Math.max(1, r.domElement.height);
          S.cam.updateProjectionMatrix();
          try { if (CBZ.skyDome && CBZ.skyDome.parent) CBZ.skyDome.parent.position.copy(S.cam.position); } catch (_) {}
          r.render(CBZ.scene, S.cam);
        } catch (_) {}
      },
    };
  }

  hideHud();
  const sub = input.subject || {};
  const paintOverlay = (factsText) => {
    const q = (k) => S.overlay.querySelector("[data-" + k + "]");
    const side = q("side"), name = q("name"), focus = q("focus"), f = q("facts");
    side.textContent = input.side === "before" ? (input.beforeLabel || "BEFORE") : (input.afterLabel || "AFTER");
    side.style.cssText = "position:absolute;left:18px;top:14px;font:700 13px/1 sans-serif;letter-spacing:.14em;padding:7px 10px;border-radius:4px;background:" +
      (input.side === "before" ? "#8d2323" : "#1f6f3a");
    name.textContent = sub.label || sub.id || "";
    name.style.cssText = "position:absolute;left:18px;top:44px;font:700 18px/1.2 sans-serif";
    focus.textContent = sub.focus || "";
    focus.style.cssText = "position:absolute;left:18px;right:18px;top:69px;font:400 12px/1.35 sans-serif;opacity:.88;max-width:860px";
    f.textContent = factsText || "";
    f.style.cssText = "position:absolute;left:18px;right:18px;bottom:14px;font:500 12px/1.3 monospace;opacity:.94;background:rgba(0,0,0,.52);padding:5px 8px;border-radius:4px";
  };
  const setCam = (cx, cy, cz, tx, ty, tz, fov) => {
    S.cam.fov = fov || 36;
    S.cam.position.set(cx, cy, cz);
    S.cam.up.set(0, 1, 0);
    S.cam.lookAt(tx, ty, tz);
    S.cam.updateProjectionMatrix();
    S.cam.updateMatrixWorld(true);
    if (CBZ.camera) {
      CBZ.camera.fov = S.cam.fov; CBZ.camera.aspect = S.cam.aspect;
      CBZ.camera.position.copy(S.cam.position); CBZ.camera.lookAt(tx, ty, tz);
      CBZ.camera.updateProjectionMatrix(); CBZ.camera.updateMatrixWorld(true);
    }
    try { if (CBZ.skySync) CBZ.skySync(); } catch (_) {}
  };
  const clearNearbyAmbient = (cx, cz, keepList) => {
    for (const c of (CBZ.cityCars || [])) {
      if (!c || !c.pos || (keepList && keepList.indexOf(c) >= 0)) continue;
      if (Math.hypot(c.pos.x - cx, c.pos.z - cz) < 26) {
        c.pos.x += 65; c.pos.z += 20;
        if (c.group) c.group.position.set(c.pos.x, c.pos.y || 0, c.pos.z);
      }
    }
  };
  const removeCar = (car) => {
    if (!car) return;
    try { if (CBZ.carOccupancyClear) CBZ.carOccupancyClear(car); } catch (_) {}
    if (car.group && car.group.parent) car.group.parent.remove(car.group);
    if (CBZ.cityCars) { const i = CBZ.cityCars.indexOf(car); if (i >= 0) CBZ.cityCars.splice(i, 1); }
  };

  const fx = Math.sin(S.heading), fz = Math.cos(S.heading);
  const rx = Math.cos(S.heading), rz = -Math.sin(S.heading);
  let metrics = {};
  let factsLine = "";

  if (sub.shot === "car-windshield-blowout") {
    if (CBZ.debris && CBZ.debris.clear) CBZ.debris.clear();
    removeCar(S.sedan); S.sedan = null;
    clearNearbyAmbient(S.sx, S.sz, []);
    const sedanModel = { name: "Bison Vista", brand: "bison", maker: "VLT", value: 3800, color: 0x203b66, s: 1.05, body: "sedan", detailStyle: "tesla-3", designStyle: "vista" };
    const car = CBZ.cityMakeCar(S.sx, S.sz, S.heading, S.vertical, sedanModel, 0.2);
    car.ai = false; car.v = 0; car.baseV = 0;
    if (car.group) car.group.visible = true;
    S.sedan = car;
    if (CBZ.player && CBZ.player.pos) { CBZ.player.driving = false; CBZ.player.pos.set(S.sx + fx * 6.5 + rx * 2.5, S.sy, S.sz + fz * 6.5 + rz * 2.5); }
    hidePlayer();
    setCam(S.sx + fx * 3.45 + rx * 1.55, S.sy + 1.56, S.sz + fz * 3.45 + rz * 1.55, S.sx + fx * 0.50, S.sy + 1.08, S.sz + fz * 0.50, 35);
    tick(20);
    if (car._proxy && CBZ.carInstances && CBZ.carInstances.release) CBZ.carInstances.release(car);
    car.pos.set(S.sx, S.sy, S.sz); car.heading = S.heading; car.v = 0;
    if (car.group) { car.group.position.set(S.sx, S.sy, S.sz); car.group.rotation.y = S.heading; car.group.visible = true; }

    const muz = new T.Vector3(S.sx + fx * 5.2 + rx * 0.25, S.sy + 1.38, S.sz + fz * 5.2 + rz * 0.25);
    const aims = [
      new T.Vector3(S.sx + fx * 0.65 + rx * 0.16, S.sy + 1.18, S.sz + fz * 0.65 + rz * 0.16),
      new T.Vector3(S.sx + fx * 0.65 - rx * 0.12, S.sy + 1.17, S.sz + fz * 0.65 - rz * 0.12),
      new T.Vector3(S.sx + fx * 0.65 + rx * 0.02, S.sy + 1.20, S.sz + fz * 0.65 + rz * 0.02),
    ];
    for (let k = 0; k < aims.length; k++) {
      const d = aims[k].clone().sub(muz).normalize();
      if (CBZ.fpsTraceShot) CBZ.fpsTraceShot("carbine", muz.x, muz.y, muz.z, d.x, d.y, d.z);
      if (k < 2) tick(2);
    }
    tick(7);
    setCam(S.sx + fx * 3.45 + rx * 1.55, S.sy + 1.56, S.sz + fz * 3.45 + rz * 1.55, S.sx + fx * 0.50, S.sy + 1.08, S.sz + fz * 0.50, 35);
    metrics = measureGlassShards();
    factsLine = `windshield(115ms)  avgThick=${metrics.avgThickMm}mm  maxThick=${metrics.maxThickMm}mm  avgSpan=${metrics.avgSpanCm}cm  maxSpan=${metrics.maxSpanCm}cm  shards=${metrics.liveGlass}  grit=${metrics.gritLive}`;
  } else if (sub.shot === "car-windshield-aftermath") {
    hidePlayer();
    tick(85);
    setCam(S.sx + fx * 2.85 + rx * 1.65, S.sy + 1.38, S.sz + fz * 2.85 + rz * 1.65, S.sx + fx * 0.35 + rx * 0.25, S.sy + 0.82, S.sz + fz * 0.35 + rz * 0.25, 38);
    metrics = measureGlassShards();
    factsLine = `windshield-aftermath(1.4s)  avgThick=${metrics.avgThickMm}mm  maxSpan=${metrics.maxSpanCm}cm  grit=${metrics.gritLive}`;
  } else if (sub.shot === "car-side-window-shatter") {
    if (CBZ.debris && CBZ.debris.clear) CBZ.debris.clear();
    removeCar(S.sedan); S.sedan = null;
    clearNearbyAmbient(S.sx, S.sz, []);
    const suvModel = { name: "Bison Frontier", brand: "bison", maker: "VLT", value: 12000, color: 0x26313d, s: 1.12, body: "suv", detailStyle: "suv", designStyle: "frontier" };
    const car = CBZ.cityMakeCar(S.sx, S.sz, S.heading, S.vertical, suvModel, 0.2);
    car.ai = false; car.v = 0; car.baseV = 0;
    if (car.group) car.group.visible = true;
    S.sideCar = car;
    hidePlayer();
    setCam(S.sx + rx * 3.25 + fx * 1.35, S.sy + 1.44, S.sz + rz * 3.25 + fz * 1.35, S.sx + rx * 0.25 + fx * 0.14, S.sy + 1.12, S.sz + rz * 0.25 + fz * 0.14, 35);
    tick(20);
    if (car._proxy && CBZ.carInstances && CBZ.carInstances.release) CBZ.carInstances.release(car);
    car.pos.set(S.sx, S.sy, S.sz); car.heading = S.heading; car.v = 0;
    if (car.group) { car.group.position.set(S.sx, S.sy, S.sz); car.group.rotation.y = S.heading; car.group.visible = true; }

    const aim = new T.Vector3(S.sx + rx * 0.72 + fx * 0.18, S.sy + 1.24, S.sz + rz * 0.72 + fz * 0.18);
    const muz = new T.Vector3(S.sx + rx * 3.8 + fx * 0.35, S.sy + 1.28, S.sz + rz * 3.8 + fz * 0.35);
    const dir = aim.clone().sub(muz).normalize();
    if (CBZ.fpsTraceShot) CBZ.fpsTraceShot("sidearm", muz.x, muz.y, muz.z, dir.x, dir.y, dir.z);
    tick(7);
    setCam(S.sx + rx * 3.25 + fx * 1.35, S.sy + 1.44, S.sz + rz * 3.25 + fz * 1.35, S.sx + rx * 0.25 + fx * 0.14, S.sy + 1.12, S.sz + rz * 0.25 + fz * 0.14, 35);
    metrics = measureGlassShards();
    factsLine = `side-window(115ms)  avgThick=${metrics.avgThickMm}mm  maxThick=${metrics.maxThickMm}mm  avgSpan=${metrics.avgSpanCm}cm  maxSpan=${metrics.maxSpanCm}cm  shards=${metrics.liveGlass}  grit=${metrics.gritLive}`;
  } else if (sub.shot === "bus-shelter-tempered") {
    if (CBZ.debris && CBZ.debris.clear) CBZ.debris.clear();
    removeCar(S.sideCar); S.sideCar = null;
    hidePlayer();
    let best = null, bestD = 1e9;
    for (const gp of (CBZ.cityGlassRecs || [])) {
      if (!gp || gp.shattered) continue;
      if (Math.min(gp.hw, gp.hd) > 0.06) continue;
      if (gp.y < 0.85 || gp.y > 1.55 || gp.hh < 0.85 || gp.hh > 1.15) continue;
      const pw = Math.max(gp.hw, gp.hd) * 2;
      if (pw < 1.0 || pw > 2.2) continue;
      const d = Math.hypot(gp.x, gp.z);
      if (d < bestD) { bestD = d; best = gp; }
    }
    if (!best) return { ok: false, err: "no bus shelter glass found" };
    const horiz = best.hd <= best.hw;
    const yc = best.yc != null ? best.yc : 1, ys = best.ys != null ? best.ys : 0;
    const nx = horiz ? ys : yc, nz = horiz ? yc : -ys;
    const ux = horiz ? yc : ys, uz = horiz ? -ys : yc;
    if (CBZ.player && CBZ.player.pos) CBZ.player.pos.set(best.x + nx * 3.8, 0, best.z + nz * 3.8);
    setCam(best.x + nx * 3.1 + ux * 0.85, best.y + 0.22, best.z + nz * 3.1 + uz * 0.85, best.x, best.y, best.z, 42);
    tick(5);
    if (CBZ.cityShatterRay) CBZ.cityShatterRay(best.x + nx * 2.2, best.y + 0.05, best.z + nz * 2.2, -nx, 0, -nz, 4.0, true, { directPlayer: true });
    tick(8);
    setCam(best.x + nx * 3.1 + ux * 0.85, best.y + 0.22, best.z + nz * 3.1 + uz * 0.85, best.x, best.y, best.z, 42);
    metrics = measureGlassShards();
    factsLine = `bus-shelter(133ms)  avgThick=${metrics.avgThickMm}mm  maxThick=${metrics.maxThickMm}mm  avgSpan=${metrics.avgSpanCm}cm  maxSpan=${metrics.maxSpanCm}cm  shards=${metrics.liveGlass}  grit=${metrics.gritLive}`;
  } else if (sub.shot === "storefront-plate-glass" || sub.shot === "storefront-settled-glass") {
    const sf = S.storefront;
    if (!sf) return { ok: false, err: "no storefront glass found" };
    const { gp, horiz, nx, nz } = sf;
    const ux = horiz ? 1 : 0, uz = horiz ? 0 : 1;
    hidePlayer();
    if (sub.shot === "storefront-plate-glass") {
      if (CBZ.debris && CBZ.debris.clear) CBZ.debris.clear();
      if (CBZ.player && CBZ.player.pos) CBZ.player.pos.set(gp.x + nx * 4.0, 0, gp.z + nz * 4.0);
      setCam(gp.x + nx * 3.4 + ux * 0.9, gp.y + 0.15, gp.z + nz * 3.4 + uz * 0.9, gp.x, gp.y - 0.1, gp.z, 44);
      tick(5);
      if (CBZ.cityShatterRay) CBZ.cityShatterRay(gp.x + nx * 2.2, gp.y + 0.05, gp.z + nz * 2.2, -nx, 0, -nz, 4.0, true, { directPlayer: true });
      tick(8);
      setCam(gp.x + nx * 3.4 + ux * 0.9, gp.y + 0.15, gp.z + nz * 3.4 + uz * 0.9, gp.x, gp.y - 0.1, gp.z, 44);
      metrics = measureGlassShards();
      factsLine = `storefront(133ms)  avgThick=${metrics.avgThickMm}mm  maxThick=${metrics.maxThickMm}mm  avgSpan=${metrics.avgSpanCm}cm  maxSpan=${metrics.maxSpanCm}cm  shards=${metrics.liveGlass}  grit=${metrics.gritLive}`;
    } else {
      tick(85);
      const gy = (CBZ.floorAt && CBZ.floorAt(gp.x + nx * 1.4, gp.z + nz * 1.4)) || 0;
      setCam(gp.x + nx * 2.6 + ux * 1.3, gy + 0.85, gp.z + nz * 2.6 + uz * 1.3, gp.x + nx * 0.7, gy + 0.05, gp.z + nz * 0.7, 42);
      metrics = measureGlassShards();
      factsLine = `storefront-settled(1.4s)  avgThick=${metrics.avgThickMm}mm  maxSpan=${metrics.maxSpanCm}cm  grit=${metrics.gritLive}`;
    }
  }

  paintOverlay(factsLine);
  window.__cbzVisualCompare.metrics = () => metrics;
  window.__cbzVisualCompare.render();
  return { ok: true, metrics, factsLine };
}

export default {
  id: "glass-shard-thickness",
  title: "Gang City: Realistic Glass Shard Thickness & Scale (Cars + Buildings)",
  description: "Compares BEFORE (origin/main — huge 30-55 cm, 4-14 cm thick ice-slab shards) vs AFTER (true 4.5-6.5 mm thin glass, realistic shard sizes, and dense pane-wide safety-glass dice & splinter showers).",
  beforeLabel: "BEFORE · origin/main",
  afterLabel: "AFTER · thin realistic glass",
  viewport: { width: 1280, height: 760 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210, cfg_BOOT_METER: 0 },
  stageTimeoutMs: 600000,
  metrics: {
    avgThickMm: { label: "avg shard thickness (mm)", unit: "mm", better: "lower" },
    maxThickMm: { label: "max shard thickness (mm)", unit: "mm", better: "lower" },
    maxSpanCm: { label: "max shard diameter (cm)", unit: "cm", better: "lower" },
    gritLive: { label: "fine pane-wide glass fragments", unit: "count", better: "higher" },
  },
  subjects,
  stage: stageGlassShardThickness,
};
