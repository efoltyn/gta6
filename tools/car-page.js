/* tools/car-page.js — A CAR WITH A FILE OF ITS OWN, standing where one would stand it.

     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --params "" --file tools/car-page.js --var __cs --scenes kanzler-front,kanzler-side,kanzler-rear,kanzler-lamp,kanzler-tail,kanzler-doors,kanzler-boot,kanzler-salon,kanzler-chairs,kanzler-dash,kanzler-night,kanzler-crash
     ... --scenes furia-front,furia-rear,furia-lamp,furia-engine,furia-doors,furia-cockpit,furia-night,furia-crash

   In front of the casino if the world has one, else on the nearest straight road.
   Starts in the moment, steps the sim, waits for nothing. Returns what it measured. */
(async () => {
  // eyes and what they look at: [metres to its nose, metres out into the road, height]; `in`: [to its nose, to its left, height], from inside
  const CARS = {
    furia: { name: "Falcone Furia", style: "aventador", front: [[5.0, 3.9, 1.35], [0.3, 0, 0.5], 36], rear: [[-4.9, 3.6, 1.5], [-0.3, 0, 0.5], 36], lamp: [[3.4, 1.55, 0.95], [2.0, 0.65, 0.52], 28], engine: [[-3.0, 0.35, 2.35], [-1.55, 0, 0.8], 34], doors: [[3.9, 4.6, 1.5], [0.1, 0, 0.75], 38], night: [[5.2, 2.9, 1.1], [0.6, 0, 0.5], 38], crash: [[4.8, 3.2, 1.3], [1.2, 0, 0.5], 36], cockpit: "driver" },
    kanzler: { name: "Adler Kanzler", style: "kanzler", front: [[5.9, 3.9, 1.55], [0.4, 0, 0.62], 36], side: [[0.3, 7.6, 1.25], [0, 0, 0.72], 40], rear: [[-5.7, 3.7, 1.6], [-0.3, 0, 0.6], 36], lamp: [[4.0, 1.35, 1.0], [2.5, 0.42, 0.62], 28], tail: [[-4.3, 1.7, 1.05], [-2.5, 0.35, 0.70], 32], doors: [[-2.7, 3.5, 1.45], [-0.30, 0, 0.74], 42], boot: [[-5.3, 1.9, 1.7], [-1.7, 0, 0.7], 38], salon: { in: [[-0.98, -0.41, 1.17], [0.30, -0.02, 0.86], 80] }, chairs: { in: [[-0.10, 0.12, 1.20], [-1.20, -0.10, 0.74], 80] }, dash: { in: [[0.02, 0.30, 1.19], [1.0, 0.02, 0.90], 72] }, night: [[6.0, 2.7, 1.25], [0.6, 0, 0.6], 38], crash: [[5.4, 3.2, 1.4], [1.4, 0, 0.6], 36] },
  };
  const C = window.CBZ, P = C.player, said = String(window.__cs || "front"), which = /^(furia|kanzler|vista)-/.exec(said), scene = which ? said.slice(which[0].length) : said, CAR = CARS[which ? which[1] : "furia"], out = { scene: said }, end = (o) => JSON.stringify(Object.assign(out, o || {})), step = (s) => { for (let i = 0; i < Math.max(1, Math.round(s * 60)); i++) { if (window.__speed && __speed.step) __speed.step(1); else C.stepSim(1 / 60); } };
  for (let i = 0; i < 600 && !(C.bootComplete && C.game && C.game.state === "playing" && C.city && C.city.arena); i++) await new Promise((r) => setTimeout(r, 200));
  if (!C.carHero || !C.carHero[CAR.style]) return end({ err: "no " + CAR.name + " of its own on this page" }); if (!CAR[scene]) return end({ err: "no such scene; there are " + Object.keys(CAR).slice(2).join(", ") });
  if (!window.__fcam) { window.__fcam = { on: null }; for (const at of [96.1, 9999]) C.onAlways(at, () => { const q = window.__fcam.on; if (q && C.camera) { C.camera.position.set(...q.eye); C.camera.lookAt(...q.at); if (q.fov && C.camera.fov !== q.fov) { C.camera.fov = q.fov; C.camera.updateProjectionMatrix(); } C.camera.updateMatrixWorld(true); if (C.playerChar && C.playerChar.group) C.playerChar.group.visible = false; } }); }
  const A = C.city.arena, Y = (x, z) => (C.floorAt ? +C.floorAt(x, z, 3) || 0 : 0), casino = (A.lots || []).concat(A.shopLots || []).find((l) => l && /casino/i.test((l.kind || "") + " " + (l.name || ""))), near = casino ? { x: casino.cx, z: casino.cz } : { x: P.pos.x, z: P.pos.z }; out.casino = !!casino;
  const R = (A.roads || []).filter((r) => r.len > 60 && !r.elevated && r.deckLo == null).sort((a, b) => { const d = (r) => { const u = r.vertical ? near.x - r.x : near.z - r.z, v = Math.max(0, Math.abs(r.vertical ? near.z - r.z : near.x - r.x) - r.len / 2 + 14); return Math.hypot(u, v); }; return d(a) - d(b); })[0]; if (!R) return end({ err: "no road" });
  const half = (R.w || 18) / 2, side = Math.sign((R.vertical ? near.x - R.x : near.z - R.z) || 1), h = R.vertical ? 0 : Math.PI / 2, s = Math.sin(h), k = Math.cos(h), rx = R.vertical ? -side : 0, rz = R.vertical ? 0 : -side;      // (rx, rz): from the kerb out into the road
  if (C.controls && C.controls.hide) C.controls.hide();
  if (P.driving && C.cityExitVehicle) C.cityExitVehicle(); if (window.__fcar) try { C.cityScrapCar(window.__fcar); } catch (e) {}
  // along the kerb to where nothing stands within three metres of it, five metres on from the middle first
  const q = [], mid = Math.max(-R.len / 2 + 16, Math.min(R.len / 2 - 16, R.vertical ? near.z - R.z : near.x - R.x)), spot = (a) => [R.vertical ? R.x - rx * (half - 2.5) : R.x + a, R.vertical ? R.z + a : R.z - rz * (half - 2.5)]; let along = mid + 5; for (const d of [5, -5, 10, -10, 15, -15, 20, -20, 26, -26]) { const a = mid + d; if (Math.abs(a) > R.len / 2 - 12) continue; const [u, v] = spot(a); if (C.queryCollidersNear) C.queryCollidersNear(u, v, 3.6, q); if (!q.some((c) => c.minX < u + 3.4 && c.maxX > u - 3.4 && c.minZ < v + 3.4 && c.maxZ > v - 3.4 && !(c.y1 != null && c.y1 < 0.3))) { along = a; break; } } const [x, z] = spot(along);
  for (const c of (C.cityCars || []).slice()) if (c && c.pos && !c.player && Math.hypot(c.pos.x - x, c.pos.z - z) < 14) try { C.cityScrapCar(c); } catch (e) {}
  // f metres to its nose, l metres out into the road (that is where one stands: the kerb has trees and meters), y up
  const at = (f, l, y) => [x + s * f + rx * l, Y(x, z) + y, z + k * f + rz * l], look = (e, t, fov) => { window.__fcam.on = { eye: at(...e), at: at(...t), fov: fov }; const w = at(e[0], e[1] + 7, 0); P.pos.set(w[0], Y(w[0], w[2]), w[2]); };
  if (C.dayPhase) C.dayPhase(scene === "night" ? 0.80 : 0.22);
  const c = window.__fcar = C.cityAddParkedCar(x, z, h, { model: C.cityEcon.CARS.find((m) => m.name === CAR.name) }); if (!c) return end({ err: "it would not stand there" }); if (C.cityWakeCar) C.cityWakeCar(c); c.owned = true; look(...CAR.front); step(0.4);
  const V = c.group.userData.carVisual || c.group; out.car = c.model && c.model.name; out.style = c.group.userData.carStyle; if (out.style !== CAR.style) return end({ err: "that is not a " + CAR.name });
  const E = CAR[scene], w = (v, u, y) => [x + s * v + k * u, Y(x, z) + y, z + k * v - s * u], road = rx * k - rz * s > 0 ? "L" : "R", open = (fn) => { for (let i = 1; i <= 24; i++) { fn(i / 24); step(1 / 60); } };
  if (E.in) { look([2, 6, 1], [0, 0, 1], E.in[2]); window.__fcam.on.eye = w(...E.in[0]); window.__fcam.on.at = w(...E.in[1]); }
  else if (E === "driver") { const I = V.userData.cabinInfo, e = I && I.eye; out.cabin = !!I; if (e) { look([2, 6, 1], [0, 0, 1], 74); window.__fcam.on.eye = w(e.z - 0.20, e.x, e.y + 0.03); window.__fcam.on.at = w(0.55, 0.12, 0.66); } }
  else if (scene === "night") { c.player = false; c._lampsOn = true; if (C.cityEnterVehicle) C.cityEnterVehicle(c); step(0.6); look(...E); }
  else if (scene === "crash") { const d = c.dims || { length: 4.78 }; if (C.cityCarImpact) C.cityCarImpact(c, { x: x + s * d.length / 2, y: Y(x, z) + 0.5, z: z + k * d.length / 2 }, { x: -s, y: 0, z: -k }, 14, null); step(0.8); look(...E); }
  else look(...E);
  if (scene === "doors") open((t) => { for (const id of CAR.style === "aventador" ? ["FL", "FR"] : ["F" + road, "R" + road]) C.carDoorPose(c, id, t); });
  if (scene === "boot" && C.carLidPose) open((t) => C.carLidPose(c, t));
  if (C.controls && C.controls.hide) C.controls.hide();          // the driving card, once read, stays away
  step(0.3); let tris = 0, draws = 0; V.traverse((o) => { if (o.isMesh && o.visible && o.geometry) { draws++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } }); out.triangles = Math.round(tris); out.draws = draws; out.engine = !!V.getObjectByName("hero_engine"); out.cockpit = !!V.getObjectByName("hero_pit"); return end();
})()
