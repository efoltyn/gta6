async function stageOccProbe(input) {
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
      if (child.id === "__occProbeOverlay") continue;
      child.style.visibility = "hidden";
    }
  };

  let S = window.__occProbeSeq;
  if (!S) {
    const booted = await until(
      () => CBZ.game && (CBZ.bootComplete || CBZ.game.state === "title") &&
        CBZ.stepSim && document.getElementById("playBtn"),
      300000
    );
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const btn = document.getElementById("playBtn");
      if (btn) btn.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 180000, 300);
    if (!playing) return { ok: false, err: "never reached city playing" };
    if (CBZ.game.cityCampaign) CBZ.game.cityCampaign.phase = "endless_contracts";
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    try { if (CBZ.dayPhase) CBZ.dayPhase(0.32); } catch (_) {} // crisp bright afternoon sun angled onto front windshields
    window.requestAnimationFrame = function () { return 0; };
    await wait(500);
    for (let i = 0; i < 45; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      try { CBZ.stepSim(1 / 60); } catch (_) {}
    }

    const cam = new T.PerspectiveCamera(34, 16 / 10, 0.05, 2000);
    const overlay = document.createElement("div");
    overlay.id = "__occProbeOverlay";
    overlay.style.cssText =
      "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;" +
      "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);

    S = window.__occProbeSeq = { cam, overlay, cars: [], savedCars: [] };
    window.__cbzVisualCompare = {
      render() {
        try {
          const r = CBZ.renderer;
          r.setSize(r.domElement.clientWidth || r.domElement.width, r.domElement.clientHeight || r.domElement.height, false);
          S.cam.aspect = r.domElement.width / r.domElement.height;
          S.cam.updateProjectionMatrix();
          try { if (CBZ.skyDome && CBZ.skyDome.parent) CBZ.skyDome.parent.position.copy(S.cam.position); } catch (_) {}
          r.render(CBZ.scene, S.cam);
        } catch (_) {}
      },
    };
  }

  hideHud();
  const sub = input.subject || {};
  const paintOverlay = (facts) => {
    const q = (k) => S.overlay.querySelector("[data-" + k + "]");
    const side = q("side"), name = q("name"), focus = q("focus"), f = q("facts");
    side.textContent = input.side === "before" ? (input.beforeLabel || "BEFORE") : (input.afterLabel || "AFTER");
    side.style.cssText = "position:absolute;left:18px;top:14px;font:700 13px/1 sans-serif;letter-spacing:.14em;padding:7px 10px;border-radius:4px;background:" +
      (input.side === "before" ? "#8d2323" : "#1f6f3a");
    name.textContent = sub.label || sub.id || "";
    name.style.cssText = "position:absolute;left:18px;top:44px;font:700 19px/1.2 sans-serif";
    focus.textContent = sub.focus || "";
    focus.style.cssText = "position:absolute;left:18px;right:18px;top:70px;font:400 12px/1.35 sans-serif;opacity:.88;max-width:820px";
    f.textContent = facts || "";
    f.style.cssText = "position:absolute;left:18px;right:18px;bottom:14px;font:500 12px/1.3 monospace;opacity:.92";
  };

  // Pick a clear road point facing sunlight (south-east / south) so windshields are brightly illuminated
  const A = CBZ.city && CBZ.city.arena;
  let sx = 0, sz = 0, heading = 0, vertical = true;
  if (A && A.roads && A.roads.length) {
    const r = A.roads[0];
    sx = r.x; sz = r.z; vertical = !!r.vertical;
    heading = vertical ? 0 : Math.PI / 2;
  }
  const sy = (CBZ.floorAt && CBZ.floorAt(sx, sz)) || 0;
  const fx = Math.sin(heading), fz = Math.cos(heading);
  const rx = Math.cos(heading), rz = -Math.sin(heading);

  // Clean up previously staged cars
  for (const old of S.cars) {
    try { if (CBZ.carOccupancyClear) CBZ.carOccupancyClear(old); } catch (_) {}
    if (old && old.group && old.group.parent) old.group.parent.remove(old.group);
    if (CBZ.cityCars) { const i = CBZ.cityCars.indexOf(old); if (i >= 0) CBZ.cityCars.splice(i, 1); }
  }
  S.cars.length = 0;

  // Move any nearby ambient cars out of our stage zone so they never photobomb the shots
  for (const c of (CBZ.cityCars || [])) {
    if (!c || !c.pos) continue;
    if (Math.hypot(c.pos.x - sx, c.pos.z - sz) < 28) {
      c.pos.x += rx * 65;
      c.pos.z += rz * 65;
      if (c.group) c.group.position.set(c.pos.x, c.pos.y || 0, c.pos.z);
    }
  }

  const spawnStaged = (model, ox, oz, extraHeading, flags) => {
    const px = sx + fx * oz + rx * ox;
    const pz = sz + fz * oz + rz * ox;
    const h = heading + (extraHeading || 0);
    const car = CBZ.cityMakeCar(px, pz, h, vertical, model, 0.2);
    if (!car) return null;
    car.ai = true; car.v = 0; car.baseV = 0;
    if (flags) Object.assign(car, flags);
    if (car.group) car.group.visible = true;
    car._stagePos = { x: px, y: (CBZ.floorAt && CBZ.floorAt(px, pz)) || sy, z: pz, h };
    S.cars.push(car);
    return car;
  };
  const sedanModel = { name: "Bison Vista", brand: "bison", maker: "VLT", value: 3800, color: 0x3c6fd6, s: 1.05, body: "sedan", detailStyle: "tesla-3", designStyle: "vista" };
  const suvModel   = { name: "Bison Frontier", brand: "bison", maker: "VLT", value: 12000, color: 0x44505e, s: 1.15, body: "suv", detailStyle: "suv", designStyle: "frontier" };

  const car = spawnStaged(sedanModel, 0, 0, 0);
  const T3 = T;
  const pin = () => { for (const c of S.cars) { c.pos.set(c._stagePos.x, c._stagePos.y, c._stagePos.z); c.heading = c._stagePos.h; c.v = 0; c.ai = true; c.wreckT = 0; } };
  const camAt = new T3.Vector3(sx + rx * 6, sy + 1.6, sz + rz * 6);
  const step = (n, keepPinned, each) => {
    for (let i = 0; i < n; i++) {
      if (keepPinned) pin();
      if (CBZ.camera && sub.shot !== "jack") CBZ.camera.position.copy(camAt);
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      try { CBZ.stepSim(1 / 60); } catch (e) { S.err = String(e && e.stack || e).slice(0, 300); }
      if (CBZ.player) { CBZ.player.hp = 100; CBZ.player.wanted = 0; }
      if (each) each(i);
    }
  };
  const frameOf = (c) => (c.group.userData && c.group.userData.carVisual) || c.group;
  const inv = new T3.Matrix4(), v = new T3.Vector3();
  const local = (c, w) => { const f = frameOf(c); f.updateWorldMatrix(true, false); inv.copy(f.matrixWorld).invert(); return v.copy(w).applyMatrix4(inv).clone(); };
  const r2 = (x) => Math.round(x * 100) / 100;
  const ci = car && CBZ.carCabinInfo ? CBZ.carCabinInfo(car) : null;
  const box = ci ? { hw: (ci.w || 1.8) / 2, belt: ci.beltY != null ? ci.beltY : ci.baseY, roof: ci.roofY != null ? ci.roofY : ci.baseY + ci.peakY, zR: ci.zRear, zF: ci.zFront } : null;
  const headOf = (p, out) => { if (p && p.char && p.char.head) { p.char.head.getWorldPosition(out); return out; } return null; };
  const hipsOf = (p, out) => { const b = p && (p === CBZ.player ? CBZ.playerChar && CBZ.playerChar.body : p.char && p.char.body); if (b) { b.getWorldPosition(out); return out; } return null; };
  const outside = (L) => box && (Math.abs(L.x) > box.hw + 0.06 || L.y > box.roof + 0.06 || L.z > box.zF + 0.15 || L.z < box.zR - 0.15);
  const trace = [];
  let metrics = {};
  if (CBZ.player && CBZ.player.pos) { const po = 30; CBZ.player.pos.set(sx + rx * po, sy + 0.05, sz + rz * po); }
  step(120, true);
  const seat = car && car.occ && car.occ.seats.find((s) => s.slot === "driver");
  const victim = seat && seat.ped;
  trace.push(`seat=${seat ? (victim ? "rig" : "blob") : "none"} box=${box && JSON.stringify(box)}`);
  const W = new T3.Vector3(), H = new T3.Vector3();
  if (sub.shot === "jack" && victim) {
    // the player walks up to the driver door and presses F
    const dl = local(car, hipsOf(victim, W) || car.pos);
    const sgn = dl.x >= 0 ? 1 : -1;
    const f = frameOf(car); f.updateWorldMatrix(true, false);
    const door = new T3.Vector3(sgn * (box.hw + 1.1), 0, dl.z).applyMatrix4(f.matrixWorld);
    CBZ.player.pos.set(door.x, sy + 0.05, door.z);
    step(10, true);
    if (CBZ.camera) CBZ.camera.position.set(door.x + rx * 3, sy + 2, door.z + rz * 3);
    const ok = CBZ.cityEnterVehicle ? CBZ.cityEnterVehicle(car, { seat: "driver" }) : "none";
    trace.push(`enter=${ok}`);
    let lap = 0, lapFirst = -1;
    step(360, true, (i) => {
      const MV = CBZ.moves;
      const pb = MV && MV.carBeat ? MV.carBeat(CBZ.player) : null;
      const vb = MV && MV.carBeat ? MV.carBeat(victim) : null;
      const pl = hipsOf(CBZ.player, W) ? local(car, W) : null;
      const vl = hipsOf(victim, H) ? local(car, H) : null;
      const vAtt = !!victim._npcAttached;
      // both hips in the driver seat at once = sitting in his lap
      if (pl && vl && Math.hypot(pl.x - vl.x, pl.z - vl.z) < 0.35 && Math.abs(pl.y - vl.y) < 0.45) { lap++; if (lapFirst < 0) lapFirst = i; }
      if (i % 12 === 0) trace.push(`${i} P:${pb || "-"}${CBZ.player.driving ? "/DRV" : ""} ${pl ? r2(pl.x) + "," + r2(pl.y) + "," + r2(pl.z) : "?"} | V:${vb || "-"} att=${vAtt ? 1 : 0} dead=${victim.dead ? 1 : 0} ${vl ? r2(vl.x) + "," + r2(vl.y) + "," + r2(vl.z) : "?"} seatPed=${seat.ped === victim ? 1 : 0} gone=${seat.gone ? 1 : 0} react=${seat.react || "-"} job=${CBZ.player._pulledOut ? 1 : 0}`);
    });
    metrics = { lapFrames: lap, lapFirst, victimOut: seat.ped === victim ? 0 : 1, playerDriving: CBZ.player.driving ? 1 : 0 };
  } else if (sub.shot === "shot" && victim) {
    headOf(victim, H);
    const dl = local(car, H); const sgn = dl.x >= 0 ? 1 : -1;
    const f = frameOf(car); f.updateWorldMatrix(true, false);
    const m = new T3.Vector3(sgn * (box.hw + 2.5), dl.y + 0.1, dl.z).applyMatrix4(f.matrixWorld);
    const d = H.clone().sub(m).normalize();
    for (let k = 0; k < 3 && !victim.dead; k++) CBZ.fpsTraceShot && CBZ.fpsTraceShot("sidearm", m.x, m.y, m.z, d.x, d.y, d.z);
    trace.push(`dead=${victim.dead} dirLocal=${JSON.stringify(local(car, m.clone().add(d)).sub(local(car, m)))}`);
    step(120, false, (i) => {
      if (i % 20 === 0) {
        const hl = headOf(victim, H) ? local(car, H) : null;
        trace.push(`${i} att=${victim._npcAttached ? 1 : 0} slumped=${victim._seatSlumped ? 1 : 0} seatPed=${seat.ped === victim ? 1 : 0} head=${hl ? r2(hl.x) + "," + r2(hl.y) + "," + r2(hl.z) : "?"} out=${hl && outside(hl) ? 1 : 0} carV=${r2(car.v || 0)} abandoned=${car.abandoned ? 1 : 0}`);
      }
    });
    metrics = { driverStillSeated: seat.ped === victim && victim._npcAttached ? 1 : 0, dead: victim.dead ? 1 : 0 };
  } else if (sub.shot === "shotjack" && victim) {
    // the car is rolling; a round through the side window kills the driver
    for (const c of S.cars) { c.v = 5; c.baseV = 5; }
    step(20, false);
    headOf(victim, H);
    let dl = local(car, H); const sgn = dl.x >= 0 ? 1 : -1;
    let f = frameOf(car); f.updateWorldMatrix(true, false);
    const m = new T3.Vector3(sgn * (box.hw + 2.0), dl.y + 0.05, dl.z).applyMatrix4(f.matrixWorld);
    const d = H.clone().sub(m).normalize();
    for (let k = 0; k < 3 && !victim.dead; k++) CBZ.fpsTraceShot && CBZ.fpsTraceShot("sidearm", m.x, m.y, m.z, d.x, d.y, d.z);
    trace.push(`dead=${victim.dead} push=${JSON.stringify(victim._deathPush || null)}`);
    let headOut = 0;
    step(200, false, (i) => {
      const hl = headOf(victim, H) ? local(car, H) : null;
      if (hl && victim._npcAttached && outside(hl)) headOut++;
      if (i % 40 === 0) trace.push(`${i} att=${victim._npcAttached ? 1 : 0} slumped=${victim._seatSlumped ? 1 : 0} seatPed=${seat.ped === victim ? 1 : 0} head=${hl ? r2(hl.x) + "," + r2(hl.y) + "," + r2(hl.z) : "?"} carV=${r2(car.v || 0)} abandoned=${car.abandoned ? 1 : 0} npcDriver=${car.npcDriver ? 1 : 0}`);
    });
    const seatedAfterShot = seat.ped === victim && victim._npcAttached ? 1 : 0;
    // walk to the driver door and press F
    dl = local(car, hipsOf(victim, W) || car.pos);
    f = frameOf(car); f.updateWorldMatrix(true, false);
    const door = new T3.Vector3((dl.x >= 0 ? 1 : -1) * (box.hw + 1.1), 0, dl.z).applyMatrix4(f.matrixWorld);
    CBZ.player.pos.set(door.x, sy + 0.05, door.z);
    step(10, false);
    const ok = CBZ.cityEnterVehicle ? CBZ.cityEnterVehicle(car, { seat: "driver" }) : "none";
    trace.push(`enter=${ok} jackPrompt=${CBZ.boardingChooseSeat ? JSON.stringify((CBZ.boardingChooseSeat(car, { seat: "driver" }) || {}).mode) : "-"}`);
    let lap = 0;
    step(300, false, (i) => {
      const MV = CBZ.moves;
      const pb = MV && MV.carBeat ? MV.carBeat(CBZ.player) : null;
      const pl = hipsOf(CBZ.player, W) ? local(car, W) : null;
      const vl = hipsOf(victim, H) ? local(car, H) : null;
      if (pl && vl && victim._npcAttached && Math.hypot(pl.x - vl.x, pl.z - vl.z) < 0.35) lap++;
      if (i % 25 === 0) trace.push(`${i} P:${pb || "-"}${CBZ.player.driving ? "/DRV" : ""} | corpse att=${victim._npcAttached ? 1 : 0} ${vl ? r2(vl.x) + "," + r2(vl.y) + "," + r2(vl.z) : "?"} seatPed=${seat.ped === victim ? 1 : 0} rag=${victim._ragSlot != null ? 1 : 0}`);
    });
    metrics = { seatedAfterShot, headOut, lapFrames: lap, corpseOut: seat.ped === victim ? 0 : 1, playerDriving: CBZ.player.driving ? 1 : 0 };
  } else if (sub.shot === "drive") {
    // the player's own body at the wheel: in, drive, steer hard, brake, out
    CBZ.player.pos.set(car.pos.x + rx * 2, sy + 0.05, car.pos.z + rz * 2);
    if (CBZ.cityEnterVehicle) CBZ.cityEnterVehicle(car, { instant: true });
    trace.push(`driving=${CBZ.player.driving}`);
    let outN = 0, n = 0; const firsts = [];
    const K = CBZ.keys || (CBZ.keys = {});
    for (let i = 0; i < 420; i++) {
      K.w = i < 300; K.a = i > 90 && i < 180; K.d = i > 200 && i < 280; K.s = i >= 300 && i < 360;
      if (CBZ.camera) CBZ.camera.position.set(car.pos.x + rx * 5, car.pos.y + 2, car.pos.z + rz * 5);
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      try { CBZ.stepSim(1 / 60); } catch (e) { S.err = String(e).slice(0, 200); }
      if (i === 380 && CBZ.cityExitVehicle) { try { CBZ.cityExitVehicle(); } catch (e) {} }
      const ch = CBZ.playerChar;
      if (!ch || !ch.head || !CBZ.player.driving) continue;
      ch.head.getWorldPosition(H); n++;
      const hl = local(car, H);
      if (outside(hl)) { outN++; if (firsts.length < 10) firsts.push(`${i}:head=${r2(hl.x)},${r2(hl.y)},${r2(hl.z)} v=${r2(car.v || 0)} steer=${r2(car._steerInput || 0)} vis=${ch.group.visible}`); }
      if (i % 30 === 0) trace.push(`${i} head=${r2(hl.x)},${r2(hl.y)},${r2(hl.z)} v=${r2(car.v || 0)}`);
    }
    for (const k in K) K[k] = false;
    trace.push(`samples=${n} outside=${outN}`); trace.push(...firsts);
    metrics = { headOutside: outN, samples: n };
  } else if (sub.shot === "peek") {
    // a car driving past, its people promoted near the camera: watch every seated head
    let outN = 0, n = 0;
    const firsts = [];
    for (let i = 0; i < 240; i++) {
      if (i === 0) { for (const c of S.cars) { c.v = 6; c.baseV = 6; } }
      if (CBZ.camera) CBZ.camera.position.set(car.pos.x + rx * 4, car.pos.y + 1.7, car.pos.z + rz * 4);
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      try { CBZ.stepSim(1 / 60); } catch (e) { S.err = String(e).slice(0, 200); }
      const seats = car.occ ? car.occ.seats : [];
      for (const st of seats) {
        if (!st.ped || !headOf(st.ped, H)) continue;
        n++;
        const hl = local(car, H);
        if (outside(hl)) { outN++; if (firsts.length < 8) firsts.push(`${i}:${st.slot} head=${r2(hl.x)},${r2(hl.y)},${r2(hl.z)} att=${st.ped._npcAttached ? 1 : 0} vis=${st.ped.group.visible} sit=${st.ped.char && st.ped.char.sitting ? 1 : 0} beat=${CBZ.moves && CBZ.moves.carBeat ? CBZ.moves.carBeat(st.ped) : "-"}`); }
      }
    }
    trace.push(`samples=${n} outside=${outN}`); trace.push(...firsts);
    metrics = { headOutside: outN, samples: n };
  }
  metrics.err = S.err ? 1 : 0;
  // the picture: from the driver's side, a little ahead, at cabin height
  if (car && car.group) {
    const f2 = frameOf(car); f2.updateWorldMatrix(true, false);
    const side = sub.shot === "shotjack" || sub.shot === "jack" ? 1 : 1;
    const cp = new T3.Vector3(side * 3.4, 1.55, 1.6).applyMatrix4(f2.matrixWorld);
    const lk = new T3.Vector3(0.2, 0.6, -0.2).applyMatrix4(f2.matrixWorld);
    S.cam.position.copy(cp); S.cam.lookAt(lk); S.cam.updateMatrixWorld(true);
  }
  paintOverlay(trace.slice(0, 3).join("  "));
  window.__cbzVisualCompare.metrics = () => metrics;
  window.__cbzVisualCompare.render();
  return { ok: true, metrics, trace, err: S.err || null };
}

export default {
  id: "car-occupants-dead",
  title: "Gang City: dead drivers stay in the seat, slump the way they were shot, get dragged out",
  viewport: { width: 960, height: 600 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: { lapFrames: { label: "frames player in victim's lap", unit: "n", better: "lower" },
    driverStillSeated: { label: "dead driver stays seated", unit: "n", better: "higher" },
    headOutside: { label: "seated head outside cabin", unit: "n", better: "lower" },
    headOut: { label: "frames a seated corpse's head is outside the glass", unit: "n", better: "lower" },
    corpseOut: { label: "corpse pulled out before you sit", unit: "n", better: "higher" },
    seatedAfterShot: { label: "shot driver still in his seat", unit: "n", better: "higher" } },
  subjects: [
    { id: "jack", shot: "jack", label: "Carjack a live driver (F at his door)" },
    { id: "shotjack", shot: "shotjack", label: "Driver shot through the side window, then you pull him out (F at his door)" },
    { id: "shot", shot: "shot", label: "Driver shot through the side window: where the body ends up" },
    { id: "drive", shot: "drive", label: "Your own head while driving and steering hard" },
  ],
  stage: stageOccProbe,
};
