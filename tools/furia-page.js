/* tools/furia-page.js — THE FALCONE FURIA, standing where one would stand it.

     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --params "" --file tools/furia-page.js --var __cs --scenes front,rear,lamp,engine,doors,cockpit,night,crash

   In front of the casino if the world has one, else on the nearest straight road.
   Starts in the moment, steps the sim, waits for nothing. Returns what it measured. */
(async () => {
  const C = window.CBZ, P = C.player, scene = String(window.__cs || "front"), out = { scene }, end = (o) => JSON.stringify(Object.assign(out, o || {})), step = (s) => { for (let i = 0; i < Math.max(1, Math.round(s * 60)); i++) { if (window.__speed && __speed.step) __speed.step(1); else C.stepSim(1 / 60); } };
  for (let i = 0; i < 600 && !(C.bootComplete && C.game && C.game.state === "playing" && C.city && C.city.arena); i++) await new Promise((r) => setTimeout(r, 200));
  if (!C.carHero || !C.carHero.aventador) return end({ err: "no city/carfuria.js on this page" });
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
  const c = window.__fcar = C.cityAddParkedCar(x, z, h, { model: C.cityEcon.CARS.find((m) => m.name === "Falcone Furia") }); if (!c) return end({ err: "it would not stand there" }); if (C.cityWakeCar) C.cityWakeCar(c); c.owned = true; look([5.0, 3.9, 1.35], [0.3, 0, 0.5], 36); step(0.4);
  const V = c.group.userData.carVisual || c.group; out.car = c.model && c.model.name; out.style = c.group.userData.carStyle; if (out.style !== "aventador") return end({ err: "that is not a Furia" });
  if (scene === "front") {} else if (scene === "rear") look([-4.9, 3.6, 1.5], [-0.3, 0, 0.5], 36); else if (scene === "lamp") look([3.4, 1.55, 0.95], [2.0, 0.65, 0.52], 28); else if (scene === "engine") look([-3.0, 0.35, 2.35], [-1.55, 0, 0.8], 34);
  else if (scene === "doors") { look([3.9, 4.6, 1.5], [0.1, 0, 0.75], 38); for (let i = 1; i <= 24; i++) { C.carDoorPose(c, "FL", i / 24); C.carDoorPose(c, "FR", i / 24); step(1 / 60); } }
  else if (scene === "cockpit") { const I = V.userData.cabinInfo, e = I && I.eye; out.cabin = !!I; if (e) { const w = (v, u, y) => [x + s * v + k * u, Y(x, z) + y, z + k * v - s * u]; look([2, 6, 1], [0, 0, 1], 74); window.__fcam.on.eye = w(e.z - 0.20, e.x, e.y + 0.03); window.__fcam.on.at = w(0.55, 0.12, 0.66); } }
  else if (scene === "night") { c.player = false; if (C.carLights || c) { c._lampsOn = true; } if (C.cityEnterVehicle) C.cityEnterVehicle(c); step(0.6); look([5.2, 2.9, 1.1], [0.6, 0, 0.5], 38); }
  else if (scene === "crash") { const ax = R.vertical ? "z" : "x"; const d = c.dims || { length: 4.78 }; C.cityCarImpact && C.cityCarImpact(c, { x: x + s * d.length / 2, y: Y(x, z) + 0.5, z: z + k * d.length / 2 }, { x: -s, y: 0, z: -k }, 14, null); step(0.8); look([4.8, 3.2, 1.3], [1.2, 0, 0.5], 36); }
  else return end({ err: "no such scene" });
  if (C.controls && C.controls.hide) C.controls.hide();          // the driving card, once read, stays away
  step(0.3); let tris = 0, draws = 0; V.traverse((o) => { if (o.isMesh && o.visible && o.geometry) { draws++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } }); out.triangles = Math.round(tris); out.draws = draws; out.engine = !!V.getObjectByName("furia_engine"); out.cockpit = !!V.getObjectByName("furia_cockpit"); return end();
})()
