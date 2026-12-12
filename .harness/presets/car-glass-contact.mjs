/* CAR GLASS CONTACT — does a car break only the glass it touches?
   Owner 2026-12-11: "driving a car near a building breaks the windows even
   when i didnt hit the building". Three real drives past one ground-floor
   storefront, the same row on both builds (the glass is re-glazed between
   pages), counted panes, all floors:
     1. drive-by     — 9 m/s along the face, the car's side 0.7 m off the glass
     2. nose-in      — 3 m/s square into one pane
     3. rear-end     — 18 m/s into a parked car, both 1.5 m off the glass
   HARNESS TRAP: stage() is serialized by toString(); keep all helpers inside. */

async function stageCarGlass(input) {
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) { try { if (test()) return true; } catch (_) {} await wait(stepMs || 250); }
    return false;
  };
  const P = CBZ.player;
  const step = (n, pre) => {
    for (let i = 0; i < n; i++) {
      if (CBZ.game && CBZ.game.state === "paused") { try { CBZ.setState("playing"); } catch (_) {} }
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      if (pre) pre(i);
      try { CBZ.stepSim(1 / 60); } catch (_) {}
      if (P) { P.dead = false; P.hp = 100; }
    }
  };

  let S = window.__carGlass;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn") && document.querySelector('[data-mode="city"]'), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) { CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false; CBZ.CONFIG.GANG_PERSIST = false; }
    document.querySelector('[data-mode="city"]').click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn"); if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 300);
    if (!playing) return { ok: false, err: "never reached city playing" };
    await until(() => { const c = document.getElementById("bootload"); return !c || getComputedStyle(c).display === "none"; }, 30000, 50);
    window.requestAnimationFrame = function () { return 0; };
    await wait(350);
    if (CBZ.dayPhase) CBZ.dayPhase(0.33);
    step(60);

    // a ground-floor storefront row (collider-backed panes, square to the
    // axes) with a clear 30 m strip of pavement in front of it
    const recs = CBZ.cityGlassRecs || [];
    const near = (x, z, r) => (CBZ.queryCollidersNear ? CBZ.queryCollidersNear(x, z, r, []) : []);
    const blocked = (x, y, z, own) => {
      for (const c of near(x, z, 0.9)) {
        if (!c || c.minX == null || (own && own.has(c))) continue;
        if (x >= c.minX - 0.25 && x <= c.maxX + 0.25 && z >= c.minZ - 0.25 && z <= c.maxZ + 0.25) {
          const y0 = c.y0 != null ? c.y0 : -1e9, y1 = c.y1 != null ? c.y1 : 1e9;
          if (y >= y0 && y <= y1) return true;
        }
      }
      return false;
    };
    const px = P.pos.x, pz = P.pos.z;
    const cands = [];
    for (const gp of recs) {
      if (!gp || gp.shattered || gp.yaw || !gp.col) continue;
      const floor = CBZ.floorAt ? (CBZ.floorAt(gp.x, gp.z) || 0) : 0;
      if (gp.y - gp.hh > floor + 0.7 || gp.y + gp.hh < floor + 1.6) continue;
      const w = Math.max(gp.hw, gp.hd) * 2;
      if (w < 0.8 || w > 3.6) continue;
      const d = Math.hypot(gp.x - px, gp.z - pz);
      if (d > 400) continue;
      cands.push({ gp, horiz: gp.hd <= gp.hw, floor, d });
    }
    cands.sort((a, b) => a.d - b.d);
    let pick = null;
    for (const a of cands) {
      const row = cands.filter((b) => b.horiz === a.horiz &&
        Math.abs(a.horiz ? b.gp.z - a.gp.z : b.gp.x - a.gp.x) < 0.2 &&
        Math.abs(a.horiz ? b.gp.x - a.gp.x : b.gp.z - a.gp.z) < 6);
      if (row.length < 2) continue;
      const own = new Set(row.map((r) => r.gp.col));
      for (const sgn of [1, -1]) {
        const nx = a.horiz ? 0 : sgn, nz = a.horiz ? sgn : 0, ux = a.horiz ? 1 : 0, uz = a.horiz ? 0 : 1;
        const plane = (a.horiz ? a.gp.z : a.gp.x) + sgn * (a.horiz ? a.gp.hd : a.gp.hw);
        let ok = true;
        for (let s = -16; s <= 16 && ok; s += 1) {
          for (const off of [0.5, 1.4, 2.4, 3.4, 4.4]) {
            const x = a.horiz ? a.gp.x + s : plane + nx * off, z = a.horiz ? plane + nz * off : a.gp.z + s;
            if (blocked(x, a.floor + 0.7, z, own) || blocked(x, a.floor + 1.3, z, own)) { ok = false; break; }
          }
        }
        // the inside must be the building: something solid within 8 m behind
        if (ok) { pick = { a, row, nx, nz, ux, uz, plane }; break; }
      }
      if (pick) break;
    }
    if (!pick) return { ok: false, err: "no storefront with a clear kerb found (" + cands.length + " ground panes)" };
    const g = pick.a.gp;
    S = window.__carGlass = { pick, cx: g.x, cz: g.z, floor: pick.a.floor };
    const ov = document.createElement("div");
    ov.id = "__carGlassFacts";
    ov.style.cssText = "position:fixed;right:22px;top:20px;z-index:2147483647;font:600 15px ui-monospace,Menlo,monospace;color:#fff;background:rgba(0,0,0,.55);padding:8px 12px;border-radius:7px;pointer-events:none";
    document.body.appendChild(ov);
    S.ov = ov;
    window.__cbzVisualCompare = { render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} } };
  }

  const { pick } = S;
  const nx = pick.nx, nz = pick.nz, ux = pick.ux, uz = pick.uz, plane = pick.plane, F = S.floor;
  const horiz = pick.a.horiz;
  // world point at s metres along the face, off metres out from the glass
  const at = (s, off) => ({ x: horiz ? S.cx + s : plane + nx * off, z: horiz ? plane + nz * off : S.cz + s });
  const hdg = (dx, dz) => Math.atan2(dx, dz);

  // fresh glass, no debris, nobody in a car, no leftover staged cars
  if (P.driving && CBZ.cityExitVehicle) { try { CBZ.cityExitVehicle(); } catch (_) {} step(20); }
  for (const c of (S.cars || [])) { try { CBZ.cityScrapCar(c); } catch (_) {} }
  S.cars = [];
  if (CBZ.cityGlassReset) CBZ.cityGlassReset();
  if (CBZ.debris && CBZ.debris.clear) CBZ.debris.clear();
  const watch = (CBZ.cityGlassRecs || []).filter((gp) => Math.abs(gp.x - S.cx) < 26 && Math.abs(gp.z - S.cz) < 26);
  const watchedBroken = () => watch.filter((gp) => gp.shattered).length;

  const park = (s, off, h) => {
    const p = at(s, off);
    const c = CBZ.cityAddParkedCar(p.x, p.z, h);
    if (c) S.cars.push(c);
    return c;
  };
  // metres from the glass plane to the car's nearest side, from the car's
  // own dims (HARNESS TRAP: an instanced car's group is empty, so a Box3 of
  // c.group measures nothing near the car)
  const sideOf = (c) => {
    const d = c._visualDims || c.dims || { width: 2, length: 4.4 };
    const hw = (+d.width || 2) / 2, hl = (+d.length || 4.4) / 2, h = c.heading || 0;
    const ext = hw * Math.abs(nx * Math.cos(h) - nz * Math.sin(h)) + hl * Math.abs(nx * Math.sin(h) + nz * Math.cos(h));
    return (c.pos.x * nx + c.pos.z * nz) - plane * (nx + nz) - ext;
  };
  const take = async (c) => {
    P.pos.set(c.pos.x + nx * 3, F + 0.2, c.pos.z + nz * 3);
    step(4);
    try { CBZ.cityEnterVehicle(c, { instant: true }); } catch (_) {}
    for (let i = 0; i < 90 && !(P.driving && (c.player || CBZ.playerCar === c)); i++) step(1);
    return !!(P.driving && (c.player || CBZ.playerCar === c));
  };
  const cruise = (c, h, v) => () => {
    c.heading = h; c.v = v; c.vx = Math.sin(h) * v; c.vz = Math.cos(h) * v; c.spin = 0;
    const cam = CBZ.camera; cam.position.set(c.pos.x + nx * 9, F + 4, c.pos.z + nz * 9); cam.lookAt(c.pos.x, F + 1, c.pos.z); cam.updateMatrixWorld(true);
  };

  const facts = {};
  const sub = input.subject.id;
  if (sub === "drive-by") {
    const h = hdg(ux, uz);
    const c = park(-16, 3.2, h);
    if (!c || !(await take(c))) return { ok: false, err: "no car to drive" };
    // put the side 0.7 m off the glass
    const side = sideOf(c);
    c.pos.x += -nx * (side - 0.7); c.pos.z += -nz * (side - 0.7);
    step(2);
    let minGap = 9;
    const run = cruise(c, h, 9);
    step(3.6 * 60, () => { run(); minGap = Math.min(minGap, sideOf(c)); });
    facts.closestSideToGlassM = +minGap.toFixed(2);
    facts.speedMs = 9;
  } else if (sub === "nose-in") {
    const h = hdg(-nx, -nz);
    const c = park(0, 7, h);
    if (!c || !(await take(c))) return { ok: false, err: "no car to drive" };
    const run = cruise(c, h, 3);
    step(2.4 * 60, run);
    step(60);
    facts.speedMs = 3;
  } else if (sub === "rear-end") {
    const h = hdg(ux, uz);
    const t = park(4, 3.0, h);
    const c = park(-18, 3.0, h);
    if (!t || !c || !(await take(c))) return { ok: false, err: "no cars" };
    for (const k of [t, c]) { const sd = sideOf(k); k.pos.x += -nx * (sd - 1.5); k.pos.z += -nz * (sd - 1.5); }
    step(2);
    const run = cruise(c, h, 18);
    let hit = false;
    step(3 * 60, () => {
      if (!hit) { run(); if (Math.hypot(c.pos.x - t.pos.x, c.pos.z - t.pos.z) < 5.2 || c._crashCD > 0) hit = true; }
    });
    facts.speedMs = 18;
    facts.targetSideToGlassM = +sideOf(t).toFixed(2);
  }
  step(20);
  facts.panesBroken = watchedBroken();

  // look at the storefront and the floors above it from across the pavement
  const ctr = at(0, 0);
  const cam = CBZ.camera;
  cam.aspect = (input.width || 1180) / Math.max(1, input.height || 700);
  cam.fov = 64; cam.near = 0.05; cam.far = Math.max(1600, cam.far || 1600);
  // back off across the pavement until something solid (the far side of
  // the street) is in the way, at most 13 m
  let back = 4;
  const solidAt = (x, y, z) => (CBZ.queryCollidersNear ? CBZ.queryCollidersNear(x, z, 0.6, []) : []).some((c) =>
    c && c.minX != null && x >= c.minX - 0.3 && x <= c.maxX + 0.3 && z >= c.minZ - 0.3 && z <= c.maxZ + 0.3 &&
    (c.y0 == null || (y >= c.y0 && y <= c.y1)));
  while (back < 13 && !solidAt(ctr.x + nx * (back + 1), F + 3.4, ctr.z + nz * (back + 1))) back += 1;
  cam.position.set(ctr.x + nx * back, F + 3.4, ctr.z + nz * back);
  cam.lookAt(ctr.x, F + 3.6, ctr.z);
  cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  try { if (CBZ.skySync) CBZ.skySync(); } catch (_) {}
  const canvas = CBZ.renderer && CBZ.renderer.domElement;
  for (const ch of Array.from(document.body.children)) {
    if (ch === canvas || ch === S.ov || (canvas && ch.contains && ch.contains(canvas))) continue;
    ch.style.visibility = "hidden";
  }
  S.ov.textContent = (input.side === "before" ? "BEFORE" : "AFTER") + " · panes broken: " + facts.panesBroken;
  if (CBZ.renderer.shadowMap) CBZ.renderer.shadowMap.needsUpdate = true;
  CBZ.renderer.render(CBZ.scene, CBZ.camera);
  const p = cam.position;
  return { ok: true, cam: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)], metrics: facts };
}

export default {
  id: "car-glass-contact",
  title: "Gang City · a car breaks only the glass it touches",
  description: "Storefront glass used to burst when a car passed within ~2.5 m, every pane within 2.5 m on every floor going with it; hard crashes (car on car, car on a pole) burst everything within 4.5-10 m. Now a car breaks the pane its body meets, and a hard crash only the panes its crushed front reaches.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90326 },
  stageTimeoutMs: 600000,
  metrics: {
    panesBroken: { label: "Panes broken (all floors, 26 m)", better: "lower" },
    closestSideToGlassM: { label: "Closest side-to-glass gap (m)" },
    targetSideToGlassM: { label: "Parked car side-to-glass (m)" },
    speedMs: { label: "Speed (m/s)" },
  },
  subjects: [
    { id: "drive-by", label: "Driving past a storefront, side 0.7 m off the glass, 9 m/s",
      focus: "The car never touches the glass. BEFORE: the panes it passes burst, and the panes above them. AFTER: none." },
    { id: "nose-in", label: "Rolling square into one storefront pane at 3 m/s",
      focus: "BEFORE: the pane and every pane within 2.5 m of it, upstairs included. AFTER: the pane(s) the car's nose meets." },
    { id: "rear-end", label: "Rear-ending a parked car at 18 m/s, both 1.5 m off the glass",
      focus: "A hard crash that never touches the building. BEFORE: the storefront bursts. AFTER: only glass a car is thrown into." },
  ],
  stage: stageCarGlass,
};
